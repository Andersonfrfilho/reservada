// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  CHARGE_KIND,
  CHARGE_STATUS,
  CardRefusedError,
  PAYMENT_ERROR_CODE,
  PaymentError,
  SavedCardNotFoundError,
  type EmbeddedSavedCardPort,
} from '@adatechnology/payment-contracts';
import type { ChargeModule, SavedCardsModule, SavedCardView, StoredCharge } from '@adatechnology/payment-module';
import { createStripePaymentProvider, type StripeProviderConfig } from '@adatechnology/stripe-payment-provider';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { DomainError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { PAYMENT_PROVIDER } from '../paymentConnection.constant';
import { RESERVATION_CHARGE_PURPOSE } from '../reservationCharge.constant';
import { buildChargeReference } from '../reservationCharge.service';
import { isValidPaymentStatusToken } from '../paymentStatusToken';

const logger = createLogger('card-payment');
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const HOLD_PURPOSES: ReadonlySet<string> = new Set([RESERVATION_CHARGE_PURPOSE.DEPOSIT, RESERVATION_CHARGE_PURPOSE.FULL]);
const UNAVAILABLE_CODES: ReadonlySet<string> = new Set([PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE, PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN]);
const DEFAULT_REFUSAL = 'O pagamento não foi aprovado. Use outro cartão ou fale com o seu banco.';

// `approved`: the bank said yes (the webhook confirms the reservation next); `analysis`: still being processed, the answer comes by the same webhook;
// `action`: the bank asks the guest to authenticate (3DS): the browser finishes it with the client secret, which only confirms this one payment.
export type CardPaymentOutcome =
  | { readonly outcome: 'approved' | 'analysis' }
  | { readonly outcome: 'action'; readonly clientSecret: string };

// Which reservation and who pays: right after the hold the signed status token is the proof (a saved card also needs the guest's own session);
// from "Minha conta" the reservation must be the guest's (BOLA).
export type CardPaymentTarget =
  | { readonly via: 'token'; readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string; readonly sessionGuestId?: string | undefined }
  | { readonly via: 'guest'; readonly tenantId: string; readonly code: string; readonly guestAccountId: string };

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'listByReference'>;
  readonly savedCards: SavedCardsModule;
  readonly loadProviderConfig: (tenantId: string) => Promise<StripeProviderConfig | undefined>;
  readonly cardPortOf?: ((config: StripeProviderConfig) => EmbeddedSavedCardPort) | undefined;
  // Which gateway takes the card today (changes when the company changes gateway): cards saved at another one are not offered any more (kept, never deleted).
  readonly cardProviderOf?: ((tenantId: string) => Promise<string>) | undefined;
  readonly now?: (() => Date) | undefined;
};

class CardPaymentError extends DomainError {}

// The person a saved card belongs to: always a logged-in guest account, never a phone or a CPF someone typed.
export const savedCardOwnerOf = (guestAccountId: string): string => `guest:${guestAccountId}`;

// The card is typed in Stripe's own form in the page (the number never reaches this server). What is kept for the next purchase is Stripe's payment method
// (`pm_...`), sealed, with the brand, the last 4 digits and the expiry. Saving is asked before the guest confirms (the open PaymentIntent is tied to a Stripe
// customer and told to keep the card) and recorded once Stripe says the payment went through; paying with a saved card confirms the same PaymentIntent.
export class CardPaymentService {
  // One attempt per reservation at a time on this instance: a double click never charges twice (Stripe's idempotency key covers another instance).
  private readonly inFlight = new Set<string>();

  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // Before the guest confirms a new card with "save this card" ticked: only for a logged-in guest paying their own reservation.
  async prepareSaving(params: { readonly target: CardPaymentTarget; readonly purpose?: string | undefined }): Promise<{ readonly isPrepared: true }> {
    const { row, owner } = await this.resolve(params.target);
    if (!owner) throw new NotFoundError('Reserva');
    const charge = await this.openCardChargeOf({ row, purpose: params.purpose });
    const port = await this.portOf(row.tenantId);
    const scope = { tenantKey: row.tenantId, ownerRef: savedCardOwnerOf(owner) };
    await port.prepareCardSaving({ chargeId: this.providerIdOf(charge), providerCustomerId: await this.customerOf(scope), ownerRef: scope.ownerRef });
    return { isPrepared: true };
  }

  // After Stripe said yes in the browser: the card is kept only when this guest asked for it on this very payment (the provider tells whose it is).
  async rememberCard(params: { readonly target: CardPaymentTarget }): Promise<{ readonly savedCard: SavedCardView | null }> {
    const { row, owner } = await this.resolve(params.target);
    if (!owner) throw new NotFoundError('Reserva');
    const port = await this.portOf(row.tenantId);
    const scope = { tenantKey: row.tenantId, ownerRef: savedCardOwnerOf(owner) };
    const charges = await this.cardChargesOf(row);
    // The browser asks right after Stripe's yes, usually before the webhook: a charge still pending here counts, Stripe says whether it succeeded.
    for (const charge of charges.filter((candidate) => candidate.status === CHARGE_STATUS.APPROVED || candidate.status === CHARGE_STATUS.PENDING)) {
      const saved = await port.savedCardOf({ chargeId: this.providerIdOf(charge) }).catch((error: unknown) => {
        logger.warn('saved card lookup failed', { reservationId: row.id, error: describeError(error) });
        return null;
      });
      if (saved && saved.ownerRef === scope.ownerRef) return { savedCard: await this.dependencies.savedCards.saveCard({ ...scope, card: saved.card, makeDefault: true }) };
    }
    return { savedCard: null };
  }

  // Pays the reservation's open card charge with a card this guest saved before.
  async payWithSavedCard(params: { readonly target: CardPaymentTarget; readonly savedCardId: string; readonly ip: string; readonly purpose?: string | undefined }): Promise<CardPaymentOutcome> {
    const { row, owner } = await this.resolve(params.target);
    // Without the guest's own session nobody's saved card exists, the same 404 as a wrong id.
    if (!owner) throw new NotFoundError('Cartão salvo');
    if (CLOSED_STATUSES.has(row.status)) throw new ValidationError('Esta reserva não está mais aguardando pagamento');
    const charge = await this.openCardChargeOf({ row, purpose: params.purpose });
    if (HOLD_PURPOSES.has(charge.purpose) && (row.status !== 'awaiting_payment' || !row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime())) {
      throw new ValidationError('O prazo para pagar esta reserva acabou');
    }
    const scope = { tenantKey: row.tenantId, ownerRef: savedCardOwnerOf(owner) };
    const resolved = await this.withSavedCardErrors(() => this.dependencies.savedCards.resolveCardSource({ ...scope, cardId: params.savedCardId }));
    if (resolved.provider !== PAYMENT_PROVIDER.STRIPE || resolved.source.kind !== 'token') throw new NotFoundError('Cartão salvo');
    const port = await this.portOf(row.tenantId);
    if (this.inFlight.has(row.id)) throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_IN_PROGRESS, status: 409, message: 'Já estamos processando um pagamento desta reserva. Aguarde um instante.' });
    this.inFlight.add(row.id);
    try {
      const result = await port.payWithSavedCard({ chargeId: this.providerIdOf(charge), token: resolved.source.token, providerCustomerId: resolved.source.providerCustomerId });
      await this.dependencies.savedCards.markCardUsed({ ...scope, cardId: params.savedCardId }).catch((error: unknown) => logger.warn('saved card bookkeeping failed', { reservationId: row.id, error: describeError(error) }));
      const outcome: CardPaymentOutcome = result.requiresAction && result.charge.embedded
        ? { outcome: 'action', clientSecret: result.charge.embedded.clientSecret }
        : { outcome: result.charge.status === CHARGE_STATUS.APPROVED ? 'approved' : 'analysis' };
      await this.audit({ row, ip: params.ip, outcome: outcome.outcome });
      return outcome;
    } catch (error) {
      if (error instanceof CardRefusedError) {
        await this.audit({ row, ip: params.ip, outcome: 'refused' });
        throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_REFUSED, status: 402, message: error.buyerMessage || DEFAULT_REFUSAL });
      }
      if (error instanceof PaymentError && UNAVAILABLE_CODES.has(error.code)) {
        logger.warn('card payment unavailable', { reservationId: row.id, error: describeError(error) });
        throw new CardPaymentError({ code: ERROR_CODES.CARD_PAYMENT_UNAVAILABLE, status: 502, message: 'Não conseguimos falar com a operadora agora. Aguarde um instante e tente de novo; se o valor já tiver entrado, não cobramos de novo.' });
      }
      throw error;
    } finally {
      this.inFlight.delete(row.id);
    }
  }

  // The guest's saved cards, the default first. Never the token. `provider` narrows to the cards one gateway can charge (a payment form); without it, all of them ("Minha conta").
  async listCards(params: { readonly tenantId: string; readonly guestAccountId: string; readonly provider?: string | undefined }): Promise<SavedCardView[]> {
    // Without a named gateway only the cards the company's current gateway can charge are listed; the others stay stored (they come back if the gateway comes back).
    const provider = params.provider ?? (await this.dependencies.cardProviderOf?.(params.tenantId));
    return this.dependencies.savedCards.listCards({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), ...(provider === undefined ? {} : { provider }) });
  }

  async setDefaultCard(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cardId: string }): Promise<SavedCardView> {
    return this.withSavedCardErrors(() => this.dependencies.savedCards.setDefaultCard({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), cardId: params.cardId }));
  }

  // Every saved card of the person (the account is being erased): each one is let go at Stripe and the sealed token goes with the row.
  async removeAllCards(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<number> {
    const scope = { tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId) };
    const cards = await this.dependencies.savedCards.listCards(scope);
    for (const card of cards) await this.forgetAndRemove({ ...scope, cardId: card.id });
    return cards.length;
  }

  async removeCard(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cardId: string; readonly ip: string }): Promise<void> {
    await this.withSavedCardErrors(() => this.forgetAndRemove({ tenantKey: params.tenantId, ownerRef: savedCardOwnerOf(params.guestAccountId), cardId: params.cardId }));
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: undefined, ip: params.ip, action: AUDIT_ACTION.GUEST_SAVED_CARD_REMOVED, targetKind: 'guest_account', targetId: params.guestAccountId, metadata: {} })
      .catch((error: unknown) => logger.warn('saved card removal audit failed', { error: describeError(error) }));
  }

  // Stripe is told first (best effort: a card Stripe cannot reach any more is still removed here).
  private async forgetAndRemove(params: { readonly tenantKey: string; readonly ownerRef: string; readonly cardId: string }): Promise<void> {
    const resolved = await this.dependencies.savedCards.resolveCardSource(params);
    if (resolved.provider === PAYMENT_PROVIDER.STRIPE && resolved.source.kind === 'token') {
      const token = resolved.source.token;
      await this.portOf(params.tenantKey).then((port) => port.forgetSavedCard({ token })).catch((error: unknown) => logger.warn('saved card not released at the provider', { error: describeError(error) }));
    }
    await this.dependencies.savedCards.removeCard(params);
  }

  private async withSavedCardErrors<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof SavedCardNotFoundError) throw new NotFoundError('Cartão salvo');
      throw error;
    }
  }

  private async resolve(target: CardPaymentTarget): Promise<{ readonly row: ReservationRow; readonly owner: string | null }> {
    if (target.via === 'guest') {
      const [row] = await this.dependencies.database.select().from(reservations)
        .where(and(eq(reservations.tenantId, target.tenantId), eq(reservations.code, target.code), eq(reservations.guestAccountId, target.guestAccountId)));
      if (!row) throw new NotFoundError('Reserva');
      return { row, owner: target.guestAccountId };
    }
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, target.tenantId), eq(reservations.code, target.code)));
    if (!row || !isValidPaymentStatusToken({ secret: target.secret, reservationId: row.id, token: target.token })) throw new NotFoundError('Reserva');
    return { row, owner: target.sessionGuestId && row.guestAccountId === target.sessionGuestId ? row.guestAccountId : null };
  }

  private async portOf(tenantId: string): Promise<EmbeddedSavedCardPort> {
    const config = await this.dependencies.loadProviderConfig(tenantId);
    if (!config) throw new ValidationError('O pagamento com cartão não está disponível agora');
    return (this.dependencies.cardPortOf ?? createStripePaymentProvider)(config);
  }

  // The Stripe customer of a card this person already saved: new cards join it, so Stripe keeps one customer per person.
  private async customerOf(scope: { readonly tenantKey: string; readonly ownerRef: string }): Promise<string | null> {
    const [card] = await this.dependencies.savedCards.listCards({ ...scope, provider: PAYMENT_PROVIDER.STRIPE });
    if (!card) return null;
    const resolved = await this.dependencies.savedCards.resolveCardSource({ ...scope, cardId: card.id }).catch(() => undefined);
    return resolved?.source.kind === 'token' ? resolved.source.providerCustomerId : null;
  }

  private providerIdOf(charge: StoredCharge): string {
    if (!charge.providerChargeId) throw new ValidationError('Não há pagamento com cartão em aberto nesta reserva');
    return charge.providerChargeId;
  }

  private async cardChargesOf(row: ReservationRow): Promise<StoredCharge[]> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) });
    return charges.filter((charge) => charge.kind === CHARGE_KIND.EMBEDDED && charge.provider === PAYMENT_PROVIDER.STRIPE);
  }

  // The pending card charge (made with the hold, or the balance's); the security deposit only when asked by name.
  private async openCardChargeOf(params: { readonly row: ReservationRow; readonly purpose: string | undefined }): Promise<StoredCharge> {
    const charge = (await this.cardChargesOf(params.row)).find((candidate) => candidate.status === CHARGE_STATUS.PENDING
      && (params.purpose === undefined ? candidate.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT : candidate.purpose === params.purpose));
    if (!charge) throw new ValidationError('Não há pagamento com cartão em aberto nesta reserva');
    return charge;
  }

  // Only the outcome and that a saved card paid: never the card, the document or the address.
  private async audit(params: { readonly row: ReservationRow; readonly ip: string; readonly outcome: string }): Promise<void> {
    await recordAudit({ executor: this.dependencies.database, tenantId: params.row.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: undefined, ip: params.ip, action: AUDIT_ACTION.RESERVATION_CARD_PAYMENT, targetKind: 'reservation', targetId: params.row.id, metadata: { outcome: params.outcome, savedCard: true } })
      .catch((error: unknown) => logger.warn('card payment audit failed', { reservationId: params.row.id, error: describeError(error) }));
  }
}
