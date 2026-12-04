// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { reservations } from '@/infra/database/schema';

import { toBillingCompanyView, type BillingCompanyView, type BillingKind, type ResolvedBilling } from './reservationBilling.types';
import type { AttributionOrigin } from '@/modules/marketing/marketing.types';
import type { PreparedCompanion } from './reservationCompanion.rules';
import type { Gender, OccasionKind } from '@/shared/booking/welcome';
import type { PaymentMethod } from '@/shared/booking/paymentTerms';

export const RESERVATION_STATUSES = ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed', 'expired', 'refused', 'cancelled'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
// Statuses that occupy the dates (the database constraint counts exactly these): a hold awaiting payment, one whose payment is approved but not settled, and a confirmed one.
// Statuses the panel may set by hand: a hold needs its deadline (placed by the booking flow) and an expiry is the job's.
export const STAFF_SETTABLE_STATUSES = ['pending', 'confirmed', 'refused', 'cancelled'] as const satisfies readonly ReservationStatus[];
export const DATE_HOLDING_STATUSES = ['awaiting_payment', 'payment_confirming', 'confirmed'] as const satisfies readonly ReservationStatus[];
// A paid stay that is on: confirmed, or approved and waiting for the money to clear (D1-a). Everything the guest or the team does with "a confirmed stay" (reminders, summary, directions, companions, reschedule, orders) takes both.
export const LIVE_RESERVATION_STATUSES = ['payment_confirming', 'confirmed'] as const satisfies readonly ReservationStatus[];
export const RESERVATION_CHANNELS = ['whatsapp', 'site', 'panel', 'ota'] as const;
export type ReservationChannel = (typeof RESERVATION_CHANNELS)[number];
export type ReservationKind = 'lodging' | 'event' | 'restaurant';
export const RESERVATION_KINDS = ['lodging', 'event', 'restaurant'] as const;
export type ReservationRequestType = 'reservation' | 'quote';

export const RESERVATION_STATUS_LABEL: Readonly<Record<ReservationStatus, string>> = {
  pending: 'Pré-reserva (aguardando confirmação)',
  awaiting_payment: 'Pré-reserva (aguardando pagamento)',
  payment_confirming: 'Em confirmação',
  confirmed: 'Confirmada',
  expired: 'Expirada',
  refused: 'Recusada',
  cancelled: 'Cancelada',
};

// One short sentence per status for tooltips (pt-BR; the site keeps its translated copies in its own i18n).
export const RESERVATION_STATUS_DESCRIPTION: Readonly<Record<ReservationStatus, string>> = {
  pending: 'A equipe ainda vai confirmar este pedido.',
  awaiting_payment: 'As datas estão reservadas até o prazo para pagar o sinal.',
  payment_confirming: 'O pagamento foi aprovado e aguarda a compensação. As datas seguem reservadas.',
  confirmed: 'Reserva confirmada.',
  expired: 'O prazo para pagar terminou e as datas foram liberadas.',
  refused: 'A equipe não pôde atender este pedido.',
  cancelled: 'Reserva cancelada.',
};

export type ReservationAddonView = { readonly productId: string; readonly label: string; readonly priceCents: number | null };

export type ReservationRow = typeof reservations.$inferSelect;

export type ReservationInput = {
  readonly kind: ReservationKind;
  readonly packageId: string | null;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  // Optional: absent = `guests` adults and no child; present, `guests` must be adults + children and `childrenAges` has one age per child.
  readonly adults?: number | undefined;
  readonly children?: number | undefined;
  readonly childrenAges?: readonly number[] | undefined;
  readonly childrenMonths?: readonly (number | null)[] | undefined;
  readonly cribsNeeded?: number | undefined;
  // Welcome surprise (all optional, never in logs or audit); undefined on update keeps the stored value.
  readonly bookerGender?: Gender | null | undefined;
  readonly bookerBirthDate?: string | null | undefined;
  readonly occasionKind?: string | null | undefined;
  readonly occasionNote?: string | null | undefined;
  readonly occasionDate?: string | null | undefined;
  readonly lovesNote?: string | null | undefined;
  // Optional extras (add-on products); undefined on update keeps the chosen ones. An id that does not apply is a 400 on `addonIds`.
  readonly addonIds?: readonly string[] | undefined;
  // The guest ticked "Quero receber ofertas personalizadas" (only the site and the guest area send it; stored as a timestamp).
  readonly offersConsent?: boolean | undefined;
  readonly notes: string;
  readonly reservedTime?: string | null;
  // Occupancy profile of a package priced by profile (spec 006); undefined on update keeps the stored one.
  readonly priceOptionKey?: string | null | undefined;
  // A pet comes along: only read by packages whose profiles are chosen from the party (a pet profile).
  readonly hasPet?: boolean | undefined;
  // Coupon typed on the site form; only the site booking sends it (see `resolveCoupon`).
  readonly couponCode?: string | null | undefined;
  // Only the site booking carries these; the company is already resolved (lookup done) and the companions already checked.
  readonly billing?: ResolvedBilling | undefined;
  readonly companions?: readonly PreparedCompanion[] | undefined;
};

// What the quote fixed when the hold was placed (integer cents); the charge is created from these, never recalculated.
export type ReservationHoldTerms = {
  readonly holdExpiresAt: Date;
  readonly paymentTotalCents: number;
  readonly depositCents: number;
  readonly balanceCents: number;
  readonly balanceDueOn: string | null;
  readonly paymentMethod: PaymentMethod;
  // Owed when the hold is made inside the cancellation deadline (T3.5); null otherwise.
  readonly securityDepositCents: number | null;
  // The discounts the quote applied, so the hold redeems exactly them (the list price, the automatic offer, the coupon's share).
  readonly listPriceCents: number;
  readonly offer: { readonly campaignId: string; readonly name: string; readonly discountCents: number } | null;
  // The quote kept the offer because it beat the typed coupon: the coupon is not redeemed.
  readonly isCouponSuperseded: boolean;
};

export type ReservationHoldView = {
  readonly expiresAt: string | null;
  readonly paymentMethod: PaymentMethod;
  readonly totalCents: number;
  readonly depositCents: number;
  readonly balanceCents: number;
  readonly balanceDueOn: string | null;
  // Same numbers the quote showed: list price, the offer (name and discount only) and the coupon's share.
  readonly listPriceCents: number | null;
  readonly offer: { readonly name: string; readonly discountCents: number } | null;
  readonly couponDiscountCents: number | null;
};

export type ReservationView = {
  readonly id: string;
  readonly code: string;
  readonly channel: ReservationChannel;
  readonly kind: ReservationKind;
  readonly requestType: ReservationRequestType;
  readonly status: ReservationStatus;
  readonly statusNote: string;
  readonly packageId: string | null;
  readonly packageName: string | null;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestPhoneFormatted: string;
  readonly guestEmail: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly cribsNeeded: number;
  // True when the guest left an occasion or something they love: the staff list shows the "Surpresa" chip, never the content.
  readonly hasSurprise: boolean;
  // The optional extras of the booking as they were when chosen (name and price are a snapshot): a pill each on the list and the detail.
  readonly addons: readonly ReservationAddonView[];
  readonly reservedTime: string | null;
  readonly notes: string;
  readonly priceOptionLabel: string | null;
  readonly estimatedPriceCents: number | null;
  readonly couponCode: string | null;
  readonly couponDiscountPercent: number | null;
  readonly discountedPriceCents: number | null;
  // Null when the request never became a hold.
  readonly hold: ReservationHoldView | null;
  readonly companionsCount: number;
  readonly billingKind: BillingKind;
  readonly company: BillingCompanyView | null;
  // Masked documents of the companions (company bookings only), in order: what the list and its export may show.
  readonly companionDocumentsMasked: readonly string[];
  readonly conversationId: string | null;
  // Where the request came from (ad click, campaign), read-only; null when no tracked origin was captured.
  readonly origin: AttributionOrigin | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

// Detail only (never in the list or exports): what the welcome surprise is prepared from.
export type WelcomeView = {
  readonly bookerGender: Gender | null;
  readonly bookerBirthDate: string | null;
  readonly occasionKind: OccasionKind | null;
  readonly occasionNote: string | null;
  readonly occasionDate: string | null;
  readonly lovesNote: string | null;
  readonly addonIds: readonly string[];
  // The guest agreed to personalised offers on this booking.
  readonly offersConsent: boolean;
};

export function toWelcomeView(row: ReservationRow, addonIds: readonly string[] = []): WelcomeView {
  return {
    bookerGender: row.bookerGender as Gender | null, bookerBirthDate: row.bookerBirthDate, occasionKind: row.occasionKind as OccasionKind | null,
    occasionNote: row.occasionNote, occasionDate: row.occasionDate, lovesNote: row.lovesNote,
    addonIds, offersConsent: row.offersConsentAt !== null,
  };
}

export type AuditEntryView = {
  readonly id: string;
  readonly action: string;
  readonly actorName: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
};

export function toReservationView(params: {
  readonly row: ReservationRow;
  readonly conversationId: string | null;
  readonly phoneFormatted: string;
  readonly companionsCount: number;
  readonly companionDocumentsMasked: readonly string[];
  readonly addons: readonly ReservationAddonView[];
  readonly origin: AttributionOrigin | null;
}): ReservationView {
  const { row } = params;
  return {
    id: row.id,
    code: row.code,
    channel: row.channel as ReservationChannel,
    kind: row.kind as ReservationKind,
    requestType: row.requestType as ReservationRequestType,
    status: row.status as ReservationStatus,
    statusNote: row.statusNote,
    packageId: row.packageId,
    packageName: row.packageName,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    guestPhoneFormatted: params.phoneFormatted,
    guestEmail: row.guestEmail,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    guests: row.guests,
    adults: row.adults,
    children: row.children,
    childrenAges: row.childrenAges,
    childrenMonths: row.childrenMonths,
    cribsNeeded: row.cribsNeeded,
    hasSurprise: row.occasionKind !== null || row.lovesNote !== null,
    addons: params.addons,
    reservedTime: row.reservedTime,
    notes: row.notes,
    priceOptionLabel: row.priceOptionLabel,
    estimatedPriceCents: row.estimatedPriceCents,
    couponCode: row.couponCode,
    couponDiscountPercent: row.couponDiscountPercent,
    discountedPriceCents: row.discountedPriceCents,
    hold: toHoldView(row),
    companionsCount: params.companionsCount,
    billingKind: row.billingKind as BillingKind,
    company: toBillingCompanyView(row),
    companionDocumentsMasked: params.companionDocumentsMasked,
    conversationId: params.conversationId,
    origin: params.origin,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toHoldView(row: ReservationRow): ReservationHoldView | null {
  if (row.paymentTotalCents === null || row.depositCents === null || row.balanceCents === null || row.paymentMethod === null) return null;
  return {
    expiresAt: row.holdExpiresAt?.toISOString() ?? null, paymentMethod: row.paymentMethod as PaymentMethod, totalCents: row.paymentTotalCents,
    depositCents: row.depositCents, balanceCents: row.balanceCents, balanceDueOn: row.balanceDueOn,
    listPriceCents: row.listPriceCents, couponDiscountCents: row.couponDiscountCents,
    offer: row.offerName === null || row.offerDiscountCents === null ? null : { name: row.offerName, discountCents: row.offerDiscountCents },
  };
}
