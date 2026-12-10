// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { InstallmentOption } from '@/shared/booking/cardInstallments';
import { pixDiscountCents } from '@/shared/booking/pixDiscount';
import type { StoredCharge } from '@adatechnology/payment-module';

import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import type { ReservationRow } from '@/modules/reservations/reservation.types';

import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import { RESERVATION_CHARGE_PURPOSE, RESERVATION_PAYMENT_STATE, type ReservationPaymentState } from './reservationCharge.constant';
import type { EmbeddedPaymentView, GuestChargeView, GuestPaymentView } from './reservationCharge.types';

// The pure reading of a hold's money: its charges and its creation job become the state the guest and the team see.
export const OPEN_JOB_STATUSES: ReadonlySet<string> = new Set(['pending', 'running']);

export type PaymentSnapshot = { readonly state: ReservationPaymentState; readonly charges: readonly StoredCharge[]; readonly creationJob: JobRecord | undefined; readonly holdExpiresAt?: Date | null | undefined };

function isReversedCharge(charge: StoredCharge): boolean {
  return charge.status === CHARGE_STATUS.REFUNDED || charge.status === CHARGE_STATUS.CHARGEBACK;
}

// The security deposit is not the stay's money: it never makes the stay "paid", nor "ready" to pay.
function isStayCharge(charge: StoredCharge): boolean {
  return charge.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT;
}

export function stateOf(params: { readonly row: ReservationRow; readonly charges: readonly StoredCharge[]; readonly creationJob: JobRecord | undefined }): ReservationPaymentState {
  const { row, creationJob } = params;
  const charges = params.charges.filter(isStayCharge);
  const hasOpenBalance = charges.some((charge) => charge.purpose === RESERVATION_CHARGE_PURPOSE.BALANCE && charge.status === CHARGE_STATUS.PENDING);
  if (row.status === 'confirmed' && hasOpenBalance) return RESERVATION_PAYMENT_STATE.BALANCE_DUE;
  if (charges.some((charge) => charge.status === CHARGE_STATUS.APPROVED)) return row.status === HOLD_STATUS.PAYMENT_CONFIRMING ? RESERVATION_PAYMENT_STATE.CLEARING : RESERVATION_PAYMENT_STATE.PAID;
  if (row.status === HOLD_STATUS.PAYMENT_CONFIRMING && charges.some(isReversedCharge)) return RESERVATION_PAYMENT_STATE.REFUNDED;
  if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return RESERVATION_PAYMENT_STATE.NONE;
  if (charges.some((charge) => charge.status === CHARGE_STATUS.PENDING)) return RESERVATION_PAYMENT_STATE.READY;
  if (creationJob && OPEN_JOB_STATUSES.has(creationJob.status)) return RESERVATION_PAYMENT_STATE.CHARGE_PENDING;
  if (creationJob?.status === 'failed') return RESERVATION_PAYMENT_STATE.CHARGE_FAILED;
  return RESERVATION_PAYMENT_STATE.NONE;
}

export type InstallmentsOf = (totalCents: number) => readonly InstallmentOption[];
const NO_INSTALLMENTS: InstallmentsOf = () => [];

export function toGuestView(snapshot: PaymentSnapshot, embedded: ReadonlyMap<string, EmbeddedPaymentView> = new Map(), installmentsOf: InstallmentsOf = NO_INSTALLMENTS, listAmountCents: number | null = null, pixDiscountPercent = 0): GuestPaymentView {
  const payable = snapshot.charges.filter((charge) => charge.status === CHARGE_STATUS.PENDING || charge.status === CHARGE_STATUS.APPROVED);
  const deposit = payable.filter((charge) => !isStayCharge(charge)).at(-1);
  const holdExpiresAt = snapshot.state === RESERVATION_PAYMENT_STATE.READY ? snapshot.holdExpiresAt ?? null : null;
  const stay = payable.filter(isStayCharge);
  // Card on Asaas (installments) and the wallets (Apple Pay, Google Pay) on Stripe live side by side: the Stripe one is shown apart, as the wallet option of the same payment.
  const hasAsaasCard = stay.some((charge) => charge.kind === 'payment_link' && charge.provider === PAYMENT_PROVIDER.ASAAS);
  const isWallet = (charge: StoredCharge): boolean => hasAsaasCard && charge.kind === 'embedded' && charge.provider === PAYMENT_PROVIDER.STRIPE && charge.status === CHARGE_STATUS.PENDING;
  const wallet = stay.filter(isWallet).at(-1);
  const view = (charge: StoredCharge): GuestChargeView => toGuestChargeView(charge, holdExpiresAt, embedded, installmentsOf, pixDiscountOfCharge(charge, listAmountCents), pixDiscountPercent);
  return {
    state: snapshot.state, charges: stay.filter((charge) => !isWallet(charge)).map(view), wallet: wallet ? view(wallet) : null,
    securityDeposit: deposit ? toGuestChargeView(deposit, null, embedded, installmentsOf, 0, 0) : null,
  };
}

// The Pix QR code the provider returns is valid for a year, but the money is only wanted until the hold falls: that is the deadline the guest sees.
export function dueAtShownOf(charge: StoredCharge, holdExpiresAt: Date | null): Date | null {
  const isHoldCharge = charge.purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT || charge.purpose === RESERVATION_CHARGE_PURPOSE.FULL;
  // A boleto is not a countdown of minutes: the date it shows is the one the reservation honors (the boleto's days plus the extra business days, never past the payment cutoff),
  // not the provider's voucher date, which the test mode shortens to minutes.
  if (isHoldCharge && charge.kind === 'boleto' && holdExpiresAt !== null) return holdExpiresAt;
  if (!isHoldCharge || holdExpiresAt === null) return charge.dueAt;
  return charge.dueAt === null || holdExpiresAt.getTime() < charge.dueAt.getTime() ? holdExpiresAt : charge.dueAt;
}

// What the Pix discount took off a stay charge: the reservation's deposit (or total) minus what the Pix charges. 0 for any other charge.
export function pixDiscountOfCharge(charge: StoredCharge, listAmountCents: number | null): number {
  const isStayPix = charge.kind === 'pix' && (charge.purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT || charge.purpose === RESERVATION_CHARGE_PURPOSE.FULL);
  return isStayPix && listAmountCents !== null ? Math.max(0, listAmountCents - charge.amountCents) : 0;
}

function toGuestChargeView(charge: StoredCharge, holdExpiresAt: Date | null, embedded: ReadonlyMap<string, EmbeddedPaymentView>, installmentsOf: InstallmentsOf, pixDiscountCents: number, pixDiscountPercent: number): GuestChargeView {
  const isPaid = charge.status === CHARGE_STATUS.APPROVED;
  return {
    purpose: charge.purpose, kind: charge.kind as GuestChargeView['kind'], status: charge.status, amountCents: charge.amountCents, currency: charge.currency, dueAt: dueAtShownOf(charge, holdExpiresAt)?.toISOString() ?? null,
    // A paid charge has nothing left to pay: its codes are not handed out again.
    pix: !isPaid && charge.pix ? { copyPaste: charge.pix.copyPaste, qrCodeBase64: charge.pix.qrCodeBase64 } : null,
    // Only a card link: the site shows the Pix code and the boleto line and bar code itself, and a card is paid in Stripe's form in the page.
    paymentUrl: isPaid || charge.kind !== 'payment_link' ? null : charge.paymentUrl,
    boleto: !isPaid && charge.boleto ? { url: charge.boleto.url, identificationField: charge.boleto.identificationField, barCode: charge.boleto.barCode } : null,
    embedded: isPaid ? null : embedded.get(charge.id) ?? null,
    provider: charge.provider, pixDiscountCents, pixOffer: pixOfferOf(charge, pixDiscountPercent),
    // A card paid on our site through Asaas can be split: the options (1x up to the company's maximum); a single option means only in one payment.
    installmentOptions: !isPaid && charge.kind === 'payment_link' && charge.provider === 'asaas' ? installmentsOf(charge.amountCents) : null,
  };
}

// The Pix discount works like a coupon that only a Pix payment can use: a card charge of the stay shows what the same stay would cost paid by Pix. Never applied to the card itself.
export function pixOfferOf(charge: StoredCharge, percent: number): GuestChargeView['pixOffer'] {
  const isStayCard = (charge.kind === 'payment_link' || charge.kind === 'embedded') && charge.status === CHARGE_STATUS.PENDING && (charge.purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT || charge.purpose === RESERVATION_CHARGE_PURPOSE.FULL);
  const discountCents = isStayCard ? pixDiscountCents({ amountCents: charge.amountCents, percent }) : 0;
  return discountCents > 0 ? { amountCents: charge.amountCents - discountCents, discountCents, percent } : null;
}
