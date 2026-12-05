// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AsaasProviderConfig } from '@adatechnology/asaas-payment-provider';
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { ChargeModule, StoredCharge } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { DomainError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { EXTERNAL_REFERENCE_SEPARATOR, PAYMENT_LINK_CHARGE_PREFIX } from '../paymentVerification.constant';
import { RESERVATION_CHARGE_PURPOSE } from '../reservationCharge.constant';
import { buildChargeReference } from '../reservationCharge.service';
import { isValidPaymentStatusToken } from '../paymentStatusToken';
import { CardPaymentUnavailableError, CardRefusedError, createAsaasCardGateway, type AsaasCardGateway, type CardData } from './asaasCardGateway';

const logger = createLogger('card-payment');
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const HOLD_PURPOSES: ReadonlySet<string> = new Set([RESERVATION_CHARGE_PURPOSE.DEPOSIT, RESERVATION_CHARGE_PURPOSE.FULL]);

export type CardPaymentInput = {
  readonly card: CardData;
  // The cardholder's CPF/CNPJ, CEP and house number: Asaas's anti-fraud asks for them. Like the card, they live only in this call.
  readonly document: string;
  readonly postalCode: string;
  readonly addressNumber: string;
  readonly email?: string | undefined;
  readonly purpose?: string | undefined;
};
// `approved`: the card network said yes (the webhook confirms the reservation next); `analysis`: Asaas holds it for a risk check, the answer comes by the same webhook.
export type CardPaymentOutcome = { readonly outcome: 'approved' | 'analysis' };

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'listByReference'>;
  readonly loadProviderConfig: (tenantId: string) => Promise<AsaasProviderConfig | undefined>;
  readonly gatewayOf?: ((config: AsaasProviderConfig) => AsaasCardGateway) | undefined;
  readonly now?: (() => Date) | undefined;
};

class CardPaymentError extends DomainError {}

// The card typed on the site, paid right there: no Asaas page in between. The card goes from the request to Asaas and nowhere else (no table, log, job or audit).
// The charge it pays is the reservation's card charge already made with the hold; the new Asaas payment carries that charge's reference, so the webhook settles it as before.
export class CardPaymentService {
  // One attempt per reservation at a time on this instance: a double click never charges twice (a second instance is covered by `findPaid`).
  private readonly inFlight = new Set<string>();

  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // Right after the hold, with no login: the signed status token is the proof. Anything else is a 404 that says nothing.
  async payByToken(params: { readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string; readonly ip: string; readonly input: CardPaymentInput }): Promise<CardPaymentOutcome> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code)));
    if (!row || !isValidPaymentStatusToken({ secret: params.secret, reservationId: row.id, token: params.token })) throw new NotFoundError('Reserva');
    return this.pay({ row, ip: params.ip, input: params.input });
  }

  // From "Minha conta": the reservation must be this guest's (BOLA).
  async payAsGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly ip: string; readonly input: CardPaymentInput }): Promise<CardPaymentOutcome> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return this.pay({ row, ip: params.ip, input: params.input });
  }

  private async pay(params: { readonly row: ReservationRow; readonly ip: string; readonly input: CardPaymentInput }): Promise<CardPaymentOutcome> {
    const { row, input } = params;
    if (CLOSED_STATUSES.has(row.status)) throw new ValidationError('Esta reserva não está mais aguardando pagamento');
    const charge = await this.cardChargeOf({ row, purpose: input.purpose });
    if (HOLD_PURPOSES.has(charge.purpose) && (row.status !== 'awaiting_payment' || !row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime())) {
      throw new ValidationError('O prazo para pagar esta pré-reserva acabou');
    }
    const email = (input.email ?? row.guestEmail ?? '').trim();
    if (email === '') throw new ValidationError('Informe o e-mail de quem paga', [{ path: 'email', message: 'Informe o e-mail de quem paga' }]);
    const config = await this.dependencies.loadProviderConfig(row.tenantId);
    if (!config) throw new ValidationError('O pagamento com cartão não está disponível agora');
    if (this.inFlight.has(row.id)) throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_IN_PROGRESS, status: 409, message: 'Já estamos processando um pagamento desta reserva. Aguarde um instante.' });
    this.inFlight.add(row.id);
    try {
      return await this.charge({ row, charge, config, email, ip: params.ip, input });
    } finally {
      this.inFlight.delete(row.id);
    }
  }

  private async charge(params: { readonly row: ReservationRow; readonly charge: StoredCharge; readonly config: AsaasProviderConfig; readonly email: string; readonly ip: string; readonly input: CardPaymentInput }): Promise<CardPaymentOutcome> {
    const { row, charge, input } = params;
    const gateway = (this.dependencies.gatewayOf ?? createAsaasCardGateway)(params.config);
    const externalReference = `${charge.reference}${EXTERNAL_REFERENCE_SEPARATOR}${charge.idempotencyKey}`;
    const holder = { name: input.card.holderName, email: params.email, document: input.document, postalCode: input.postalCode, addressNumber: input.addressNumber, phone: row.guestPhone };
    try {
      const already = await gateway.findPaid(externalReference);
      const result = already ?? await gateway.pay({
        customerId: await gateway.findOrCreateCustomer(holder), amountCents: charge.amountCents, description: `Reserva ${row.code}`, externalReference, card: input.card, holder, payerIp: params.ip, now: this.now(),
      });
      if (charge.providerChargeId?.startsWith(PAYMENT_LINK_CHARGE_PREFIX)) await gateway.removeLink(charge.providerChargeId.slice(PAYMENT_LINK_CHARGE_PREFIX.length));
      await this.audit({ row, ip: params.ip, outcome: result.outcome });
      return { outcome: result.outcome };
    } catch (error) {
      if (error instanceof CardRefusedError) {
        await this.audit({ row, ip: params.ip, outcome: 'refused' });
        throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_REFUSED, status: 402, message: error.guestMessage });
      }
      if (error instanceof CardPaymentUnavailableError) {
        logger.warn('card payment unavailable', { reservationId: row.id, error: describeError(error) });
        throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_UNAVAILABLE, status: 502, message: 'Não conseguimos falar com a operadora agora. Aguarde um instante e tente de novo; se o valor já tiver entrado, não cobramos de novo.' });
      }
      throw error;
    }
  }

  // The pending card charge (a card link made with the hold, or the balance's); the security deposit only when asked by name.
  private async cardChargeOf(params: { readonly row: ReservationRow; readonly purpose: string | undefined }): Promise<StoredCharge> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.row.tenantId, reference: buildChargeReference(params.row.id) });
    const charge = charges.find((candidate) => candidate.status === CHARGE_STATUS.PENDING && candidate.kind === 'payment_link'
      && (params.purpose === undefined ? candidate.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT : candidate.purpose === params.purpose));
    if (!charge) throw new ValidationError('Não há pagamento com cartão em aberto nesta reserva');
    return charge;
  }

  // Only the outcome: never the card, the document or the address.
  private async audit(params: { readonly row: ReservationRow; readonly ip: string; readonly outcome: string }): Promise<void> {
    await recordAudit({ executor: this.dependencies.database, tenantId: params.row.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: undefined, ip: params.ip, action: AUDIT_ACTION.RESERVATION_CARD_PAYMENT, targetKind: 'reservation', targetId: params.row.id, metadata: { outcome: params.outcome } })
      .catch((error: unknown) => logger.warn('card payment audit failed', { reservationId: params.row.id, error: describeError(error) }));
  }
}
