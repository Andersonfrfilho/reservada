// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeDto, ChargePayerAddress } from '@adatechnology/payment-contracts';

import type { ReservationHoldView } from '@/modules/reservations/reservation.types';
import type { InstallmentOption } from '@/shared/booking/cardInstallments';
import type { ReservationPaymentState } from './reservationCharge.constant';

// Only what the guest needs to pay: no charge id, provider id, reference or idempotency key.
export type GuestChargeView = {
  readonly purpose: string;
  readonly kind: ChargeDto['kind'];
  readonly status: ChargeDto['status'];
  readonly amountCents: number;
  readonly currency: string;
  readonly dueAt: string | null;
  readonly pix: { readonly copyPaste: string; readonly qrCodeBase64: string | null } | null;
  readonly paymentUrl: string | null;
  readonly boleto: { readonly url: string | null; readonly identificationField: string | null; readonly barCode: string | null } | null;
  // Paid in the page (Stripe Payment Element: card, Apple Pay, Google Pay); null for every other kind.
  readonly embedded: EmbeddedPaymentView | null;
  // The gateway that holds the charge; a card is typed in Stripe's form (`embedded`) or on our own form (`asaas`, with the installment options).
  readonly provider: string;
  readonly installmentOptions: readonly InstallmentOption[] | null;
  // What the company's Pix discount took off this charge (0 when it is not a Pix of the stay or there is no discount); `amountCents` is already net of it.
  readonly pixDiscountCents: number;
  // On a card charge of the stay: what it would cost paid by Pix (the Pix discount is a coupon only Pix can use); null when there is no discount or the charge is not a card.
  readonly pixOffer: { readonly amountCents: number; readonly discountCents: number; readonly percent: number } | null;
};

// The publishable key is public by design; the client secret only confirms this one PaymentIntent, is asked to Stripe on each read and never stored.
export type EmbeddedPaymentView = { readonly provider: 'stripe'; readonly publishableKey: string; readonly clientSecret: string };

// `wallet`: the Stripe charge for Apple Pay / Google Pay, offered next to the card paid on Asaas; null when there is none.
// `securityDeposit`: the deposit's own charge (T3.5), apart from the stay's charges; null when none is open or paid.
export type GuestPaymentView = { readonly state: ReservationPaymentState; readonly charges: readonly GuestChargeView[]; readonly wallet: GuestChargeView | null; readonly securityDeposit: GuestChargeView | null };

// The no-login payment page (link by e-mail or chat): what identifies the reservation and what is owed, never the guest's own data.
export type PaymentLinkView = {
  readonly code: string; readonly status: string; readonly packageName: string | null; readonly checkIn: string; readonly checkOut: string | null;
  readonly hold: ReservationHoldView | null; readonly payment: GuestPaymentView;
};

// The team sees the creation retry (how many tries, when the next one runs) next to the charges.
export type StaffPaymentView = {
  readonly state: ReservationPaymentState;
  readonly charges: readonly ChargeDto[];
  readonly creation: { readonly attempts: number; readonly maxAttempts: number; readonly nextAttemptAt: string | null } | null;
  // Why the creation job failed, as a stable code (e.g. PAYMENT_CONFIG_INVALID); null unless the state is `charge_failed`.
  readonly failureReason: string | null;
  // How many installments the guest chose on the card (Asaas); null when not paid by card or in one payment before this was recorded.
  readonly installments: number | null;
  // What the Pix discount took off the stay's Pix charge (0 when none).
  readonly pixDiscountCents: number;
  // Where each Stripe object lives: ids and the dashboard link (team only; `environment` null when the company has no Stripe connection).
  readonly stripe: { readonly environment: 'test' | 'live' | null; readonly references: readonly StripeChargeReference[] };
};

// `provider` says which gateway holds the charge (`paymentId` is that gateway's own id, `dashboardUrl` opens it there).
export type StripeChargeReference = { readonly provider: string; readonly chargeId: string; readonly purpose: string; readonly status: string; readonly paymentId: string | null; readonly dashboardUrl: string | null };

export type EnsureChargeParams = {
  readonly tenantId: string;
  readonly reservationId: string;
  // The guest's CPF/CNPJ typed on the form: lives only in this call (a boleto needs it; the product never stores it).
  readonly payerDocument?: string | undefined;
  // Stripe's boleto also needs the payer's address: typed with the CPF, lives only in this call.
  readonly payerAddress?: ChargePayerAddress | undefined;
};
