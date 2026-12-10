// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createAsaasPaymentProvider, type AsaasProviderConfig } from '@adatechnology/asaas-payment-provider';
import {
  CHARGE_STATUS,
  CardRefusedError,
  PAYMENT_ERROR_CODE,
  PaymentError,
  SavedCardNotFoundError,
  type CardPaymentPort,
  type CardSource,
} from '@adatechnology/payment-contracts';
import type { ChargeModule, SavedCardsModule, SavedCardView, StoredCharge } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import { isInstallmentCountAllowed, type InstallmentRules } from '@/shared/booking/cardInstallments';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { DomainError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { PAYMENT_PROVIDER } from '../paymentConnection.constant';
import { PAYMENT_LINK_CHARGE_PREFIX } from '../paymentVerification.constant';
import { RESERVATION_CHARGE_PURPOSE } from '../reservationCharge.constant';
import { buildChargeReference } from '../reservationCharge.service';
import { isValidPaymentStatusToken } from '../paymentStatusToken';
import { createAsaasPaymentLinkRemover, type PaymentLinkRemover } from './asaasPaymentLinks';

const logger = createLogger('asaas-card-payment');
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const HOLD_PURPOSES: ReadonlySet<string> = new Set([RESERVATION_CHARGE_PURPOSE.DEPOSIT, RESERVATION_CHARGE_PURPOSE.FULL]);
const UNAVAILABLE_CODES: ReadonlySet<string> = new Set([PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE, PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN]);
const DEFAULT_REFUSAL = 'O pagamento não foi aprovado. Confira os dados do cartão ou use outro cartão.';

export type AsaasTypedCard = { readonly holderName: string; readonly number: string; readonly expiryMonth: string; readonly expiryYear: string; readonly cvv: string };

// A card typed now (with the cardholder's CPF/CNPJ, CEP and house number that Asaas's anti-fraud asks for) or one this guest saved before.
// Like the card, the typed data lives only in this call.
export type AsaasCardPaymentInput =
  | { readonly kind: 'typed'; readonly card: AsaasTypedCard; readonly document: string; readonly postalCode: string; readonly addressNumber: string; readonly email?: string | undefined; readonly saveCard?: boolean | undefined; readonly purpose?: string | undefined; readonly installments?: number | undefined }
  | { readonly kind: 'saved'; readonly savedCardId: string; readonly purpose?: string | undefined; readonly installments?: number | undefined };

// `approved`: the card network said yes (the webhook confirms the reservation next); `analysis`: Asaas holds it for a risk check, the answer comes by the same webhook.
export type AsaasCardPaymentOutcome = { readonly outcome: 'approved' | 'analysis'; readonly savedCard: SavedCardView | null; readonly installments: number };

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'listByReference'>;
  readonly savedCards: SavedCardsModule;
  readonly loadProviderConfig: (tenantId: string) => Promise<AsaasProviderConfig | undefined>;
  readonly cardPortOf?: ((config: AsaasProviderConfig) => CardPaymentPort) | undefined;
  readonly linkRemoverOf?: ((config: AsaasProviderConfig) => PaymentLinkRemover) | undefined;
  readonly now?: (() => Date) | undefined;
  // The company's installment rules (max and minimum installment): the browser's count is only honoured inside them.
  readonly loadInstallmentRules: (tenantId: string) => Promise<InstallmentRules>;
};

class AsaasCardPaymentError extends DomainError {}

// The person a saved card belongs to: always a logged-in guest account, never a phone or a CPF someone typed.
export const savedCardOwnerOf = (guestAccountId: string): string => `guest:${guestAccountId}`;

// The card typed on the site (or saved before), paid right there: no Asaas page in between. The card goes from the request to the SDK's provider and nowhere else
// (no table, log, job or audit); a saved card is only the provider's token, sealed, with the brand and the last 4 digits.
// The charge it pays is the reservation's card charge made with the hold; the new Asaas payment carries that charge's reference and key, so the webhook settles it as before
// and the provider finds it again instead of charging twice.
export class AsaasCardPaymentService {
  // One attempt per reservation at a time on this instance: a double click never charges twice (a second instance is covered by the provider's lookup by key).
  private readonly inFlight = new Set<string>();

  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // Right after the hold, with no login: the signed status token is the proof. A saved card needs the guest logged in as the reservation's own account.
  async payByToken(params: { readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string; readonly ip: string; readonly sessionGuestId?: string | undefined; readonly input: AsaasCardPaymentInput }): Promise<AsaasCardPaymentOutcome> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code)));
    if (!row || !isValidPaymentStatusToken({ secret: params.secret, reservationId: row.id, token: params.token })) throw new NotFoundError('Reserva');
    const owner = params.sessionGuestId && row.guestAccountId === params.sessionGuestId ? row.guestAccountId : null;
    return this.pay({ row, owner, ip: params.ip, input: params.input });
  }

  // From "Minha conta": the reservation must be this guest's (BOLA).
  async payAsGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly ip: string; readonly input: AsaasCardPaymentInput }): Promise<AsaasCardPaymentOutcome> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return this.pay({ row, owner: params.guestAccountId, ip: params.ip, input: params.input });
  }

  // The guest's saved cards for the current provider, the default first. Never the token.
  async listCards(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<SavedCardView[]> {
    return this.dependencies.savedCards.listCards({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), provider: PAYMENT_PROVIDER.ASAAS });
  }

  async setDefaultCard(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cardId: string }): Promise<SavedCardView> {
    return this.withSavedCardErrors(() => this.dependencies.savedCards.setDefaultCard({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), cardId: params.cardId }));
  }

  // Every saved card of the person, of any provider (the account is being erased): the sealed token goes with the row.
  async removeAllCards(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<number> {
    const scope = { tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId) };
    const cards = await this.dependencies.savedCards.listCards(scope);
    for (const card of cards) await this.dependencies.savedCards.removeCard({ ...scope, cardId: card.id });
    return cards.length;
  }

  async removeCard(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cardId: string; readonly ip: string }): Promise<void> {
    await this.withSavedCardErrors(() => this.dependencies.savedCards.removeCard({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), cardId: params.cardId }));
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: undefined, ip: params.ip, action: AUDIT_ACTION.GUEST_SAVED_CARD_REMOVED, targetKind: 'guest_account', targetId: params.guestAccountId, metadata: {} })
      .catch((error: unknown) => logger.warn('saved card removal audit failed', { error: describeError(error) }));
  }

  private async withSavedCardErrors<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof SavedCardNotFoundError) throw new NotFoundError('Cartão salvo');
      throw error;
    }
  }

  private async pay(params: { readonly row: ReservationRow; readonly owner: string | null; readonly ip: string; readonly input: AsaasCardPaymentInput }): Promise<AsaasCardPaymentOutcome> {
    const { row, input } = params;
    if (CLOSED_STATUSES.has(row.status)) throw new ValidationError('Esta reserva não está mais aguardando pagamento');
    const charge = await this.cardChargeOf({ row, purpose: input.purpose });
    if (HOLD_PURPOSES.has(charge.purpose) && (row.status !== 'awaiting_payment' || !row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime())) {
      throw new ValidationError('O prazo para pagar esta reserva acabou');
    }
    const config = await this.dependencies.loadProviderConfig(row.tenantId);
    if (!config) throw new ValidationError('O pagamento com cartão não está disponível agora');
    const source = await this.sourceOf({ row, owner: params.owner, input });
    if (this.inFlight.has(row.id)) throw new AsaasCardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_IN_PROGRESS, status: 409, message: 'Já estamos processando um pagamento desta reserva. Aguarde um instante.' });
    this.inFlight.add(row.id);
    try {
      return await this.charge({ row, charge, config, source, owner: params.owner, ip: params.ip, input });
    } finally {
      this.inFlight.delete(row.id);
    }
  }

  private async sourceOf(params: { readonly row: ReservationRow; readonly owner: string | null; readonly input: AsaasCardPaymentInput }): Promise<CardSource> {
    const { row, owner, input } = params;
    if (input.kind === 'saved') {
      // Without the guest's own session nobody's saved card exists, the same 404 as a wrong id.
      if (!owner) throw new NotFoundError('Cartão salvo');
      const resolved = await this.withSavedCardErrors(() => this.dependencies.savedCards.resolveCardSource({ tenantKey: row.tenantId, ownerRef: savedCardOwnerOf(owner), cardId: input.savedCardId }));
      if (resolved.provider !== PAYMENT_PROVIDER.ASAAS) throw new NotFoundError('Cartão salvo');
      return resolved.source;
    }
    const email = (input.email ?? row.guestEmail ?? '').trim();
    if (email === '') throw new ValidationError('Informe o e-mail de quem paga', [{ path: 'email', message: 'Informe o e-mail de quem paga' }]);
    return {
      kind: 'card',
      card: { holderName: input.card.holderName, number: input.card.number, expiryMonth: Number(input.card.expiryMonth), expiryYear: Number(input.card.expiryYear), cvv: input.card.cvv },
      holder: { name: input.card.holderName, email, document: input.document, postalCode: input.postalCode, addressNumber: input.addressNumber, phone: phoneOf(row.guestPhone) },
    };
  }

  private async charge(params: { readonly row: ReservationRow; readonly charge: StoredCharge; readonly config: AsaasProviderConfig; readonly source: CardSource; readonly owner: string | null; readonly ip: string; readonly input: AsaasCardPaymentInput }): Promise<AsaasCardPaymentOutcome> {
    const { row, charge, input, owner } = params;
    const cards = (this.dependencies.cardPortOf ?? createAsaasPaymentProvider)(params.config);
    const rules = await this.dependencies.loadInstallmentRules(row.tenantId);
    const installments = input.installments ?? 1;
    if (!isInstallmentCountAllowed({ count: installments, totalCents: charge.amountCents, ...rules })) throw new ValidationError('Número de parcelas não permitido para este valor', [{ path: 'installments', message: 'Número de parcelas não permitido para este valor' }]);
    const wantsToSave = input.kind === 'typed' && input.saveCard === true && owner !== null;
    try {
      const result = await cards.chargeCard({
        amount: { cents: charge.amountCents, currency: charge.currency }, reference: charge.reference, idempotencyKey: charge.idempotencyKey,
        description: `Reserva ${row.code}`, source: params.source, payerIp: params.ip, saveCard: wantsToSave, installments,
      });
      const outcome = outcomeOf(result.charge.status);
      if (charge.providerChargeId?.startsWith(PAYMENT_LINK_CHARGE_PREFIX)) {
        await (this.dependencies.linkRemoverOf ?? createAsaasPaymentLinkRemover)(params.config).removeLink(charge.providerChargeId.slice(PAYMENT_LINK_CHARGE_PREFIX.length));
      }
      const savedCard = await this.afterCharge({ row, owner, input, token: result.savedCard });
      await this.recordInstallments({ row, installments });
      await this.audit({ row, ip: params.ip, outcome, savedCard: input.kind === 'saved', installments });
      return { outcome, savedCard, installments };
    } catch (error) {
      if (error instanceof CardRefusedError) {
        await this.audit({ row, ip: params.ip, outcome: 'refused', savedCard: input.kind === 'saved', installments });
        throw new AsaasCardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_REFUSED, status: 402, message: error.buyerMessage || DEFAULT_REFUSAL });
      }
      if (error instanceof PaymentError && UNAVAILABLE_CODES.has(error.code)) {
        logger.warn('card payment unavailable', { reservationId: row.id, error: describeError(error) });
        throw new AsaasCardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_UNAVAILABLE, status: 502, message: 'Não conseguimos falar com a operadora agora. Aguarde um instante e tente de novo; se o valor já tiver entrado, não cobramos de novo.' });
      }
      throw error;
    }
  }

  // The payment went through: keep the new card (it becomes the default) or note when the saved one was used. A failure here never undoes the payment.
  private async afterCharge(params: { readonly row: ReservationRow; readonly owner: string | null; readonly input: AsaasCardPaymentInput; readonly token: Parameters<SavedCardsModule['saveCard']>[0]['card'] | null }): Promise<SavedCardView | null> {
    const { row, owner, input, token } = params;
    if (!owner) return null;
    const scope = { tenantKey: row.tenantId, ownerRef: savedCardOwnerOf(owner) };
    try {
      if (input.kind === 'saved') {
        await this.dependencies.savedCards.markCardUsed({ ...scope, cardId: input.savedCardId });
        return null;
      }
      if (!token) {
        if (input.saveCard) logger.warn('card not saved: the provider returned no token', { reservationId: row.id });
        return null;
      }
      return await this.dependencies.savedCards.saveCard({ ...scope, card: token, makeDefault: true });
    } catch (error) {
      logger.warn('saved card bookkeeping failed', { reservationId: row.id, error: describeError(error) });
      return null;
    }
  }

  // How many installments the guest chose, for the team and the receipt. A failure here never undoes the payment.
  private async recordInstallments(params: { readonly row: ReservationRow; readonly installments: number }): Promise<void> {
    await this.dependencies.database.update(reservations).set({ paymentInstallments: params.installments, updatedAt: this.now() })
      .where(and(eq(reservations.tenantId, params.row.tenantId), eq(reservations.id, params.row.id)))
      .catch((error: unknown) => logger.warn('installments not recorded', { reservationId: params.row.id, error: describeError(error) }));
  }

  // The pending card charge (a card link made with the hold, or the balance's); the security deposit only when asked by name.
  private async cardChargeOf(params: { readonly row: ReservationRow; readonly purpose: string | undefined }): Promise<StoredCharge> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.row.tenantId, reference: buildChargeReference(params.row.id) });
    const charge = charges.find((candidate) => candidate.status === CHARGE_STATUS.PENDING && candidate.kind === 'payment_link' && candidate.provider === PAYMENT_PROVIDER.ASAAS
      && (params.purpose === undefined ? candidate.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT : candidate.purpose === params.purpose));
    if (!charge) throw new ValidationError('Não há pagamento com cartão em aberto nesta reserva');
    return charge;
  }

  // Only the outcome and whether a saved card paid: never the card, the document or the address.
  private async audit(params: { readonly row: ReservationRow; readonly ip: string; readonly outcome: string; readonly savedCard: boolean; readonly installments: number }): Promise<void> {
    await recordAudit({ executor: this.dependencies.database, tenantId: params.row.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: undefined, ip: params.ip, action: AUDIT_ACTION.RESERVATION_CARD_PAYMENT, targetKind: 'reservation', targetId: params.row.id, metadata: { outcome: params.outcome, savedCard: params.savedCard, installments: params.installments } })
      .catch((error: unknown) => logger.warn('card payment audit failed', { reservationId: params.row.id, error: describeError(error) }));
  }
}

// `approved` or `analysis`; anything else from a card that was not refused is read as still being checked (the webhook decides).
function outcomeOf(status: string): 'approved' | 'analysis' {
  if (status === CHARGE_STATUS.APPROVED) return 'approved';
  if (status === CHARGE_STATUS.FAILED) throw new CardRefusedError(PAYMENT_PROVIDER.ASAAS, DEFAULT_REFUSAL);
  return 'analysis';
}

// Brazilian phone without the country code (Asaas wants DDD + number).
function phoneOf(value: string): string {
  const digits = value.replace(/\D/g, '');
  return (digits.length === 12 || digits.length === 13) && digits.startsWith('55') ? digits.slice(2) : digits;
}
