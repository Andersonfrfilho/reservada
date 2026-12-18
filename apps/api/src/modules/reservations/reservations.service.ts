// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { sessions } from '@adatechnology/meta-whatsapp-module';
import { users } from '@adatechnology/user-module/schema';
import { and, asc, count, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import type { AttributionOrigin } from '@/modules/marketing/marketing.types';
import { auditEvents, contacts, guestAccounts, reservationClaimTokens, reservations } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { FrozenPriceEditRefusedError, NotFoundError, PaymentAlreadyReceivedError, PriceChangedMeanwhileError, ReservationDatesUnavailableError, ValidationError } from '@/shared/errors/AppError';
import { canonicalPhoneSql, formatPhone } from '@/shared/text/formatters';
import { anyOf, buildOrderBy, type SortDirection } from '@/shared/http/listQuery';
import { buildSearchCondition } from '@/shared/text/searchFilter';
import { insertWithUniqueCode } from '@/shared/text/publicCode';
import { dateColumnInRange } from '@/shared/time/dateRangeQuery';

import { listBookedRangesBySpaces, type BookedRange } from './bookedRanges.queries';
import { CHANGE_ORIGIN, diffReservationRows, type ChangeOrigin } from './reservationChanges';
import { guardOverlap } from './guardOverlap';
import { applyDiscount } from '@/modules/campaigns/campaignDiscount';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { isPublicChannel } from '@/shared/booking/publicChannel';
import { MAXIMUM_STAY_NIGHTS } from '@/shared/booking/stayPricing';
import { INVALID_COUPON_MESSAGE } from '@/modules/campaigns/campaign.constant';
import { CouponAlreadyUsedByPersonError, hasPersonUsedCoupon, withCouponLock } from '@/modules/campaigns/couponPersonUse';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { OFFER_ORDER_KIND } from '@/modules/campaigns/campaign.constant';
import { listAddonsByReservation, replaceReservationAddons } from './reservationAddons.queries';
import { resolveAddonChange, resolveChosenAddons } from './reservationAddons.rules';
import { preparePackageBooking } from './reservationPackageRules';
import { discountColumns, redeemQuotedOffer, type AppliedOffer } from './reservationOffers';
import type { CompanionView } from './reservationCompanion.types';
import { countCompanionsByReservation, listCompanionRows, listCompanionViews, listMaskedDocumentsByReservation, syncChildAges } from './reservationCompanions.queries';
import { slotOfPosition } from './reservationCompanion.types';
import { resolveParty, type Party } from '@/shared/booking/party';
import { isGender, resolveBirthDate, resolveWelcome, type Welcome } from '@/shared/booking/welcome';
import { CompanionsLimitExceededError } from './reservationCompanions.errors';
import { insertCompanions } from './reservationCompanions.service';
import type { Gender } from '@/shared/booking/welcome';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { BILLING_KIND, type BillingKind, type ResolvedBilling } from './reservationBilling.types';
import { JOB_CANCELLING_STATUSES } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { scheduleChargeCancellation } from '@/modules/payments/chargeCancellation';
import {
  toReservationView, toWelcomeView, type AuditEntryView, type WelcomeView, type ReservationChannel, type ReservationInput, type ReservationKind, type ReservationRow,
  type ReservationHoldTerms, type ReservationRequestType, type ReservationStatus, type ReservationView,
} from './reservation.types';

export const RESERVATION_CODE_PREFIX = 'RES';

export type { BookedRange } from './bookedRanges.queries';

export type CreateReservationParams = {
  readonly executor?: DatabaseExecutor;
  readonly tenantId: string;
  readonly channel: ReservationChannel;
  readonly input: ReservationInput;
  readonly requestType?: ReservationRequestType | undefined;
  readonly guestAccountId?: string | undefined;
  readonly createdByStaffId?: string | undefined;
  readonly ip?: string | undefined;
  // The site language of the guest; guest e-mails go out in it. Absent = Portuguese.
  readonly locale?: SiteLocale | undefined;
  // Set only by `PlaceHoldService`: the request is stored as an `awaiting_payment` hold with the quoted terms.
  readonly hold?: ReservationHoldTerms | undefined;
};

function changesFrozenPrice(params: { readonly before: ReservationRow; readonly input: ReservationInput; readonly party: ReturnType<typeof resolveParty> }): boolean {
  const { before, input, party } = params;
  return input.packageId !== before.packageId || input.checkIn !== before.checkIn || input.checkOut !== before.checkOut
    || party.adults !== before.adults || party.childrenAges.join(',') !== before.childrenAges.join(',');
}

export type QuotedDiscounts = Pick<ReservationHoldTerms, 'listPriceCents' | 'offer' | 'isCouponSuperseded'>;

export type ListReservationsParams = {
  readonly tenantId: string;
  readonly status?: readonly ReservationStatus[] | undefined;
  readonly channel?: readonly ReservationChannel[] | undefined;
  readonly sortBy?: string | undefined;
  readonly sortDirection?: SortDirection | undefined;
  readonly kind?: readonly ReservationKind[] | undefined;
  readonly billing?: readonly BillingKind[] | undefined;
  readonly search?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly page: number;
  readonly perPage: number;
};

type RedeemCouponParams = {
  readonly tenantId: string; readonly channel: ReservationChannel; readonly input: ReservationInput; readonly requestType: string | undefined; readonly isHold: boolean;
  readonly prepared: { readonly estimatedPriceCents: number | null }; readonly reservationId: string; readonly customerRef: string;
  readonly guestAccountId: string | null | undefined; readonly executor: DatabaseExecutor;
};
type AppliedCoupon = { readonly couponCode: string | null; readonly discountPercent: number; readonly discountedPriceCents: number | null };

function nightsOf(stay: { readonly checkIn: string; readonly checkOut: string | null }): number {
  return stay.checkOut === null ? 0 : Math.round((Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / 86_400_000);
}

// An expired hold gave its use back too (the expire_hold timer releases it), so a late payment that reopens it takes the use again.
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const logger = createLogger('reservations');

type TenantReservation = { readonly tenantId: string; readonly reservationId: string };

export class ReservationsService {
  // Plugged by the application: tells the team a request arrived (after the commit, never inside it).
  onCreated?: (tenantId: string, view: ReservationView) => Promise<void>;
  // Plugged by the application: after the commit of a panel cancel or refuse (a paid reservation with an authorized note tells the team). Best effort, never blocks the change.
  onCancelledOrRefused?: (params: TenantReservation) => Promise<void>;
  // Plugged by the application: where the reservation's timers are cancelled when it is cancelled, refused or expired. Absent (demo data), there are none.
  jobScheduler?: ReservationJobScheduler;
  // Plugged by the application: where the coupon a booking typed (or the automatic campaign) is resolved. Absent (demo data), no discount applies.
  // Plugged by the application: the attribution of the WhatsApp conversation of this phone (last 30 days), for requests that did not carry a code.
  describeOrigins?: (ids: readonly string[]) => Promise<Map<string, AttributionOrigin>>;
  resolveAttributionId?: (params: { readonly tenantId: string; readonly phone: string }) => Promise<string | undefined>;
  // Plugged by the application: the company's holidays, so the stored estimate follows the package's holiday price rule. Absent, no night is a holiday.
  holidayCalendars?: Pick<HolidayCalendarProvider, 'calendarForRange'>;
  // Plugged by the application: refuses a new booking (site or WhatsApp) from a person who reached the yearly limit of paid cancellations. Absent (demo data), nothing is refused.
  bookingGate?: (params: { readonly tenantId: string; readonly person: { readonly phone: string; readonly email: string | null | undefined; readonly guestAccountId: string | null | undefined }; readonly contact: string }) => Promise<void>;
  campaigns?: Pick<CampaignSiteService, 'resolveCoupon' | 'resolveLegacyDiscount' | 'findAutomatic' | 'redeemForBooking' | 'releaseBooking' | 'estimateBooking'>;

  constructor(
    private readonly database: Database,
    private readonly contactsRepository: ContactsRepository,
    private readonly realtimeHub: RealtimeHub,
  ) {}

  async create(params: CreateReservationParams): Promise<ReservationView> {
    const executor = params.executor ?? this.database;
    // A person who cancelled as many paid reservations as the company allows this year waits for the team (the panel's own bookings and quote requests are never held back).
    if (this.bookingGate && params.createdByStaffId === undefined && params.requestType !== 'quote' && params.channel !== 'panel' && params.input.kind !== 'restaurant') {
      await this.bookingGate({ tenantId: params.tenantId, person: { phone: params.input.guestPhone, email: params.input.guestEmail, guestAccountId: params.guestAccountId }, contact: '' });
    }
    const party = resolveParty(params.input);
    const prepared = await preparePackageBooking({
      executor, tenantId: params.tenantId, input: { ...params.input, guests: party.guests, adults: party.adults, children: party.children }, isQuote: params.requestType === 'quote',
      holidayCalendars: this.holidayCalendars,
    });
    const input = { ...params.input, checkIn: prepared.checkIn, checkOut: prepared.checkOut };
    ensureDateOrder(input);
    const welcome = welcomeColumns(input);
    const chosenAddons = await resolveChosenAddons({
      database: this.database, tenantId: params.tenantId, addonIds: input.addonIds ?? [], kind: input.kind, packageId: input.packageId, occasionKind: welcome.occasionKind,
      orderer: { birthDate: resolveBirthDate({ value: input.bookerBirthDate }), onDate: input.checkIn },
    });
    const companions = input.companions ?? [];
    if (companions.length > party.guests - 1) throw new CompanionsLimitExceededError({ maximum: party.guests - 1 });
    const { packageName } = prepared;
    const contact = await this.contactsRepository.upsert({ executor, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const reservationId = randomUUID();
    const attributionId = await this.resolveAttributionId?.({ tenantId: params.tenantId, phone: contact.phone });
  const { coupon, row } = await withCouponLock({ database: this.database, tenantId: params.tenantId, transaction: params.executor, work: async () => {
    const quoted: QuotedDiscounts | undefined = params.hold;
    const { coupon, offer } = await this.redeemDiscounts({ tenantId: params.tenantId, channel: params.channel, input, requestType: params.requestType, quoted, prepared, reservationId, customerRef: contact.phone, guestAccountId: params.guestAccountId, executor });
    const discounts = discountColumns({ estimatedPriceCents: prepared.estimatedPriceCents, offer, couponDiscountedPriceCents: coupon?.discountedPriceCents, isHold: quoted !== undefined });
    if (params.hold && (discounts.discountedPriceCents ?? prepared.estimatedPriceCents) !== params.hold.paymentTotalCents) {
      await this.campaigns?.releaseBooking({ tenantId: params.tenantId, reservationId, hasOffer: offer !== undefined });
      throw new PriceChangedMeanwhileError();
    }
    const row = await insertWithUniqueCode({
      prefix: RESERVATION_CODE_PREFIX,
      insert: (code) => executor.transaction(async (savepoint) => {
        const [inserted] = await savepoint.insert(reservations).values({
          id: reservationId, tenantId: params.tenantId, code, locale: params.locale ?? DEFAULT_SITE_LOCALE, contactId: contact.id, guestAccountId: params.guestAccountId ?? null,
          channel: params.channel, kind: input.kind, requestType: params.requestType ?? 'reservation', packageId: input.packageId, packageName,
          guestName: input.guestName.trim(), guestPhone: contact.phone, guestEmail: input.guestEmail?.trim().toLowerCase() || null,
          checkIn: input.checkIn, checkOut: input.checkOut, guests: party.guests, adults: party.adults, children: party.children, childrenAges: [...party.childrenAges],
          childrenMonths: [...party.childrenMonths], cribsNeeded: party.cribsNeeded, bookerGender: resolveGender(input.bookerGender), bookerBirthDate: resolveBirthDate({ value: input.bookerBirthDate }), ...welcome,
          offersConsentAt: params.channel === 'site' && input.offersConsent === true ? new Date() : null,
          reservedTime: input.reservedTime ?? null, notes: input.notes.trim(),
          priceOptionKey: prepared.priceOptionKey, priceOptionLabel: prepared.priceOptionLabel, estimatedPriceCents: prepared.estimatedPriceCents,
          couponCode: coupon?.couponCode ?? null, couponDiscountPercent: coupon?.discountPercent ?? null, ...discounts,
          attributionId: attributionId ?? null, createdByStaffId: params.createdByStaffId ?? null, ...billingColumns(input.billing), ...(params.hold ? holdColumns(params.hold) : {}),
        }).returning();
        if (!inserted) throw new NotFoundError('Reserva');
        await insertCompanions({ executor: savepoint, tenantId: params.tenantId, reservationId: inserted.id, companions });
        await replaceReservationAddons({ executor: savepoint, tenantId: params.tenantId, reservationId: inserted.id, change: { keptIds: [], added: chosenAddons } });
        return inserted;
      }),
    }).catch(async (error: unknown) => {
      if (coupon || offer) await this.campaigns?.releaseBooking({ tenantId: params.tenantId, reservationId, hasOffer: offer !== undefined });
      throw error;
    });
    return { coupon, row };
  } });
    if (row.offersConsentAt && params.guestAccountId) {
      await executor.update(guestAccounts).set({ offersConsentAt: row.offersConsentAt }).where(and(eq(guestAccounts.id, params.guestAccountId), isNull(guestAccounts.offersConsentAt)));
    }
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.createdByStaffId ?? params.guestAccountId, ip: params.ip,
      actorKind: params.createdByStaffId ? 'staff' : params.guestAccountId ? 'guest' : 'system',
      action: AUDIT_ACTION.RESERVATION_CREATED, targetKind: 'reservation', targetId: row.id, metadata: { channel: params.channel },
    });
    const view = await this.toView({ tenantId: params.tenantId, row, executor });
    if (!params.executor) await this.announceCreated({ tenantId: params.tenantId, view });
    return view;
  }

  // A hold redeems exactly what its quote applied: the automatic offer or the typed coupon, never both (one discount per booking).
  // Any other request keeps the one discount of the booking (the typed coupon, or the automatic campaign when none was typed).
  private async redeemDiscounts(params: Omit<RedeemCouponParams, 'isHold'> & { readonly quoted: QuotedDiscounts | undefined }): Promise<{ readonly coupon: AppliedCoupon | undefined; readonly offer: AppliedOffer | undefined }> {
    const { campaigns } = this;
    const quotedOffer = params.quoted?.offer ?? null;
    if (!campaigns || quotedOffer === null) {
      const isSuperseded = params.quoted?.isCouponSuperseded === true;
      return { coupon: isSuperseded ? undefined : await this.redeemCoupon({ ...params, isHold: params.quoted !== undefined }), offer: undefined };
    }
    // The quote already left the offer out for a person who used it; a use taken in between makes the quoted price stale.
    const person = { phone: params.customerRef, email: params.input.guestEmail, guestAccountId: params.guestAccountId };
    if (params.prepared.estimatedPriceCents !== null && await hasPersonUsedCoupon({ executor: params.executor, tenantId: params.tenantId, person })) throw new PriceChangedMeanwhileError();
    const offer = await redeemQuotedOffer({
      campaigns, tenantId: params.tenantId, offer: quotedOffer, reservationId: params.reservationId, packageId: params.input.packageId,
      priceCents: params.prepared.estimatedPriceCents, customerRef: params.customerRef,
    });
    // One discount per booking: the quote kept the offer only because it beat (or tied) the coupon. A typed coupon the quote did not mark as beaten
    // is one it refused (invalid, used up), so redeeming it here refuses the hold with the same error; if it ever redeemed, the total would no longer
    // match the quote and the hold is refused (PriceChangedMeanwhileError) with both uses released, so the booking never carries two discounts.
    try {
      const afterOffer = { estimatedPriceCents: params.prepared.estimatedPriceCents === null ? null : params.prepared.estimatedPriceCents - offer.discountCents };
      const coupon = params.quoted?.isCouponSuperseded === true ? undefined : await this.redeemCoupon({ ...params, prepared: afterOffer, isHold: true });
      return { coupon, offer };
    } catch (error) {
      await campaigns.releaseBooking({ tenantId: params.tenantId, reservationId: params.reservationId, hasOffer: true });
      throw error;
    }
  }

  // The percent comes from the campaign, never from the form; an invalid typed coupon refuses the request (400) before anything is stored.
  // An automatic offer the module cannot redeem any more (limit reached) simply does not apply; a hold is priced by the quote, which only knows typed codes.
  private async redeemCoupon(params: RedeemCouponParams): Promise<AppliedCoupon | undefined> {
    const { campaigns } = this;
    if (!campaigns) return undefined;
    const chosen = await campaigns.resolveLegacyDiscount({ tenantId: params.tenantId, couponCode: params.input.couponCode, isAutomaticAllowed: params.requestType !== 'quote' && !params.isHold });
    if (!chosen) return undefined;
    const { coupon, isTyped } = chosen;
    // Only a request with a price estimate redeems a use, so only that one is held to one use per person.
    if (params.prepared.estimatedPriceCents !== null && await hasPersonUsedCoupon({
      executor: params.executor, tenantId: params.tenantId, person: { phone: params.customerRef, email: params.input.guestEmail, guestAccountId: params.guestAccountId },
    })) {
      // The public site answers exactly as for an invalid coupon, so it cannot tell a stranger that a contact already has a discounted reservation.
      if (isTyped) throw isPublicChannel(params.channel) ? new ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' }) : new CouponAlreadyUsedByPersonError();
      return undefined;
    }
    try {
      const { discountedPriceCents } = await campaigns.redeemForBooking({
        tenantId: params.tenantId, coupon, reservationId: params.reservationId, packageId: params.input.packageId, priceCents: params.prepared.estimatedPriceCents, customerRef: params.customerRef,
      });
      return { couponCode: coupon.couponCode, discountPercent: coupon.discountPercent, discountedPriceCents };
    } catch (error) {
      if (isTyped || !(error instanceof ValidationError)) throw error;
      return undefined;
    }
  }

  // Refused, cancelled or expired gives the use back; reopening (a late payment included) takes it again. The team is the authority on a reopen, so a coupon that no longer redeems is logged, not refused.
  private async syncCouponWithStatus(params: { readonly tenantId: string; readonly before: ReservationRow; readonly after: ReservationRow }): Promise<void> {
    const { campaigns } = this;
    const { before, after } = params;
    const hasOffer = after.offerCampaignId !== null;
    if (!campaigns || (after.couponDiscountPercent === null && !hasOffer)) return;
    const wasClosed = CLOSED_STATUSES.has(before.status);
    const isClosed = CLOSED_STATUSES.has(after.status);
    if (isClosed && !wasClosed) {
      await campaigns.releaseBooking({ tenantId: params.tenantId, reservationId: after.id, hasOffer });
      return;
    }
    if (!wasClosed || isClosed) return;
    // Decision: the team decides a reopen, so the row stays reopened (no 409); a use that cannot be taken again is logged as an error for the alerting, not swallowed as a warning.
    const warn = (error: unknown) => logger.error('reopened reservation kept without its coupon or offer use', { reservationId: after.id, error: describeError(error) });
    if (hasOffer && after.offerCampaignId !== null) {
      await campaigns.redeemForBooking({
        tenantId: params.tenantId, coupon: { couponCode: null, campaignId: after.offerCampaignId }, orderKind: OFFER_ORDER_KIND, reservationId: after.id, packageId: after.packageId,
        priceCents: after.listPriceCents, customerRef: after.guestPhone,
      }).catch(warn);
    }
    if (after.couponDiscountPercent === null) return;
    const coupon = after.couponCode ? { couponCode: after.couponCode } : await campaigns.findAutomatic({ tenantId: params.tenantId });
    if (!coupon) return;
    const listPriceCents = after.listPriceCents ?? after.estimatedPriceCents;
    await campaigns.redeemForBooking({
      tenantId: params.tenantId, coupon, reservationId: after.id, packageId: after.packageId, priceCents: listPriceCents === null ? null : listPriceCents - (after.offerDiscountCents ?? 0), customerRef: after.guestPhone,
    }).catch(warn);
  }

  // The estimate after an edit: the module prices a coupon with a code; an automatic offer (no code) keeps the stored percent.
  private async estimateDiscount(params: { readonly tenantId: string; readonly before: ReservationRow; readonly priceCents: number | null }): Promise<number | null> {
    const { before, priceCents } = params;
    if (before.couponDiscountPercent === null || priceCents === null) return null;
    const quoted = before.couponCode && this.campaigns
      ? await this.campaigns.estimateBooking({ tenantId: params.tenantId, couponCode: before.couponCode, packageId: before.packageId, priceCents }) : null;
    return quoted ?? applyDiscount({ priceCents, discountPercent: before.couponDiscountPercent });
  }

  // Gives back the coupon use and, when the row has one, the automatic offer use.
  async releaseCoupon(params: TenantReservation): Promise<void> {
    if (!this.campaigns) return;
    const [row] = await this.database.select({ offerCampaignId: reservations.offerCampaignId }).from(reservations)
      .where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId)));
    await this.campaigns.releaseBooking({ ...params, hasOffer: row?.offerCampaignId != null });
  }

  async announceCreated(params: { readonly tenantId: string; readonly view: ReservationView }): Promise<void> {
    this.publish({ tenantId: params.tenantId, reservationId: params.view.id });
    await this.onCreated?.(params.tenantId, params.view);
  }

  publish(params: TenantReservation): void {
    this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.RESERVATION, payload: { id: params.reservationId } });
  }

  async list(params: ListReservationsParams): Promise<{ items: ReservationView[]; total: number }> {
    const where = and(...buildFilters(params));
    const [totalRow] = await this.database.select({ total: count() }).from(reservations).where(where);
    const rows = await this.database.select().from(reservations).where(where)
      .orderBy(...buildOrderBy({ ...params, columns: RESERVATION_SORT_COLUMNS, fallback: [asc(reservations.status), desc(reservations.createdAt)] }))
      .limit(params.perPage).offset((params.page - 1) * params.perPage);
    return { items: await this.toViews({ tenantId: params.tenantId, rows }), total: totalRow?.total ?? 0 };
  }

  async findById(params: TenantReservation): Promise<ReservationView & { welcome: WelcomeView; companions: CompanionView[]; history: AuditEntryView[]; guestAccount: { readonly isEmailVerified: boolean; readonly isPhoneVerified: boolean } | null }> {
    const row = await this.findRow(params);
    const [account] = row.guestAccountId ? await this.database.select({ email: guestAccounts.emailVerifiedAt, phone: guestAccounts.phoneVerifiedAt }).from(guestAccounts).where(eq(guestAccounts.id, row.guestAccountId)) : [];
    const history = await this.database.select({ event: auditEvents, actorName: users.name }).from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorId))
      .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, row.id)))
      .orderBy(desc(auditEvents.createdAt));
    const view = await this.toView({ tenantId: params.tenantId, row, executor: this.database });
    return {
      ...view,
      welcome: toWelcomeView(row, view.addons.map((addon) => addon.productId)),
      // Only the state (confirmed or pending), never the address or the number.
      guestAccount: account ? { isEmailVerified: account.email !== null, isPhoneVerified: account.phone !== null } : null,
      companions: await listCompanionViews({ executor: this.database, reservationId: row.id }),
      history: history.map(({ event, actorName }) => ({
        id: event.id, action: event.action, actorName, metadata: event.metadata, createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async update(params: ActorParams & { readonly reservationId: string; readonly input: ReservationInput }): Promise<ReservationView> {
    const before = await this.findRow(params);
    const isQuote = before.requestType === 'quote';
    const party = resolveParty(params.input);
    // A stay already past the pricing cap, edited and still past it, keeps the price it has (a longer one asked of a normal stay is refused by the pricing).
    // A hold's price (with its offer and coupon) is frozen: an edit that changes it goes through the price-change flow (T3.4), never silently here.
    const isFrozenHold = before.listPriceCents !== null || before.offerCampaignId !== null;
    if (isFrozenHold && changesFrozenPrice({ before, input: params.input, party })) throw new FrozenPriceEditRefusedError();
    const isPriceKept = isFrozenHold || (nightsOf(before) > MAXIMUM_STAY_NIGHTS && nightsOf(params.input) > MAXIMUM_STAY_NIGHTS);
    // The panel keeps the profile already chosen unless it sends another one.
    const prepared = await preparePackageBooking({
      executor: this.database, tenantId: params.tenantId, isQuote, holidayCalendars: this.holidayCalendars, skipPricing: isPriceKept,
      input: { ...params.input, guests: party.guests, adults: party.adults, children: party.children, priceOptionKey: params.input.priceOptionKey === undefined && params.input.packageId === before.packageId ? before.priceOptionKey : params.input.priceOptionKey },
    });
    const input = { ...params.input, checkIn: prepared.checkIn, checkOut: prepared.checkOut };
    ensureDateOrder(input);
    const welcome = welcomeUpdate({ input, before });
    const addonIds = input.addonIds;
    const addonChange = addonIds === undefined ? undefined : await resolveAddonChange({
      database: this.database, tenantId: params.tenantId, addonIds, kind: input.kind, packageId: input.packageId,
      occasionKind: welcome.occasionKind === undefined ? before.occasionKind : welcome.occasionKind,
      storedIds: ((await listAddonsByReservation({ executor: this.database, reservationIds: [before.id] })).get(before.id) ?? []).map((addon) => addon.productId),
    });
    await this.ensureRoomForCompanions({ reservationId: params.reservationId, party });
    const { packageName } = prepared;
    const contact = await this.contactsRepository.upsert({ executor: this.database, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const priceFields = isPriceKept
      ? { priceOptionKey: before.priceOptionKey, priceOptionLabel: before.priceOptionLabel, estimatedPriceCents: before.estimatedPriceCents }
      : { priceOptionKey: prepared.priceOptionKey, priceOptionLabel: prepared.priceOptionLabel, estimatedPriceCents: prepared.estimatedPriceCents };
    const discountedPriceCents = isPriceKept ? before.discountedPriceCents : await this.estimateDiscount({ tenantId: params.tenantId, before, priceCents: prepared.estimatedPriceCents });
    const [row] = await guardOverlap(() => this.database.update(reservations).set({
      kind: input.kind, packageId: input.packageId, packageName, guestName: input.guestName.trim(), guestPhone: contact.phone,
      contactId: contact.id, guestEmail: input.guestEmail?.trim().toLowerCase() || null, checkIn: input.checkIn,
      checkOut: input.checkOut, guests: party.guests, adults: party.adults, children: party.children, childrenAges: [...party.childrenAges],
      childrenMonths: [...party.childrenMonths], cribsNeeded: party.cribsNeeded, ...welcome,
      notes: input.notes.trim(), updatedAt: new Date(),
      ...priceFields,
      discountedPriceCents,
    }).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning());
    if (!row) throw new NotFoundError('Reserva');
    await syncChildAges({ executor: this.database, reservationId: row.id, childrenAges: party.childrenAges });
    if (addonChange) await replaceReservationAddons({ executor: this.database, tenantId: params.tenantId, reservationId: row.id, change: addonChange });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_UPDATED, targetKind: 'reservation', targetId: row.id,
      metadata: { origin: CHANGE_ORIGIN.PANEL, changes: diffReservationRows({ before, after: row }) },
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
  }

  async setStatus(params: ActorParams & { readonly reservationId: string; readonly status: ReservationStatus; readonly note: string }): Promise<ReservationView> {
    const current = await this.findRow(params);
    const [row] = await guardOverlap(() => this.database.transaction(async (transaction) => {
      const updated = await transaction.update(reservations)
        .set({ status: params.status, statusNote: params.note.trim(), updatedAt: new Date() })
        .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning();
      if (updated.length > 0 && JOB_CANCELLING_STATUSES.has(params.status)) {
        await this.jobScheduler?.cancelPending({ reservationId: params.reservationId }, { transaction });
        if (this.jobScheduler) await scheduleChargeCancellation({ scheduler: this.jobScheduler, executor: transaction, tenantId: params.tenantId, reservationId: params.reservationId });
      }
      return updated;
    }));
    if (!row) throw new NotFoundError('Reserva');
    await this.syncCouponWithStatus({ tenantId: params.tenantId, before: current, after: row });
    if (params.status === 'cancelled' || params.status === 'refused') {
      await this.database.update(reservationClaimTokens).set({ usedAt: new Date() })
        .where(and(eq(reservationClaimTokens.reservationId, row.id), isNull(reservationClaimTokens.usedAt)));
      await this.notifyCancelledOrRefused({ tenantId: params.tenantId, reservationId: row.id });
    }
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: row.id,
      metadata: { from: current.status, to: params.status, note: params.note.trim(), origin: CHANGE_ORIGIN.PANEL, changes: diffReservationRows({ before: current, after: row }) },
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
  }

  private async notifyCancelledOrRefused(params: TenantReservation): Promise<void> {
    try { await this.onCancelledOrRefused?.(params); } catch (error) { logger.warn('cancelled reservation notice failed', { reservationId: params.reservationId, error: error instanceof Error ? error.message : 'unknown' }); }
  }

  // The same change the panel makes (overlap guard, coupon use, audit), made by the system and only from the statuses given: under the row lock, a status that already moved is left alone.
  // `inTransaction` carries the caller's own writes into the same transaction. The team's `statusNote` is not touched.
  async setStatusBySystem(params: TenantReservation & { readonly from: readonly ReservationStatus[]; readonly to: ReservationStatus; readonly origin: ChangeOrigin; readonly reason: string; readonly inTransaction?: (transaction: DatabaseExecutor) => Promise<void> }): Promise<{ readonly changed: boolean; readonly before: ReservationRow }> {
    const [row, before] = await guardOverlap(() => this.database.transaction(async (transaction) => {
      const [locked] = await transaction.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).for('update');
      if (!locked) throw new NotFoundError('Reserva');
      if (!params.from.includes(locked.status as ReservationStatus)) return [undefined, locked] as const;
      const [updated] = await transaction.update(reservations).set({ status: params.to, updatedAt: new Date() }).where(eq(reservations.id, params.reservationId)).returning();
      await params.inTransaction?.(transaction);
      // Same transaction as the change: a confirmation can never exist without its trail.
      if (updated) {
        await recordAudit({
          executor: transaction, tenantId: params.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: updated.id,
          metadata: { from: locked.status, to: params.to, reason: params.reason, origin: params.origin },
        });
      }
      return [updated, locked] as const;
    }));
    if (!row) return { changed: false, before };
    await this.syncCouponWithStatus({ tenantId: params.tenantId, before, after: row });
    return { changed: true, before };
  }

  // The guest gives up a reservation that is still waiting for payment (or a plain request) and has no money on it: closed as `cancelled`, timers and the open charge
  // taken back in the same transaction, coupon use given back, audited as the guest's own act. Paid, authorized or reversed money refuses it (409): that goes to the team.
  async cancelUnpaidByGuest(params: TenantReservation & { readonly guestAccountId: string; readonly ip?: string | undefined }): Promise<{ readonly changed: boolean }> {
    const [row, before] = await guardOverlap(() => this.database.transaction(async (transaction) => {
      const [locked] = await transaction.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).for('update');
      if (!locked || locked.guestAccountId !== params.guestAccountId) throw new NotFoundError('Reserva');
      if (locked.status !== 'pending' && locked.status !== 'awaiting_payment') return [undefined, locked] as const;
      const money = await transaction.execute(sql`SELECT 1 AS found FROM payment.charges c WHERE c.tenant_key = ${params.tenantId} AND c.reference = ${`reservation:${params.reservationId}`} AND c.status IN ('approved', 'authorized', 'refunded', 'chargeback') LIMIT 1`);
      if (money.length > 0) throw new PaymentAlreadyReceivedError('Esta reserva já tem pagamento. Para cancelar e pedir a devolução, fale com a equipe.');
      const [updated] = await transaction.update(reservations).set({ status: 'cancelled', updatedAt: new Date() }).where(eq(reservations.id, params.reservationId)).returning();
      if (this.jobScheduler) {
        await this.jobScheduler.cancelPending({ reservationId: params.reservationId }, { transaction });
        await scheduleChargeCancellation({ scheduler: this.jobScheduler, executor: transaction, tenantId: params.tenantId, reservationId: params.reservationId });
      }
      await transaction.update(reservationClaimTokens).set({ usedAt: new Date() }).where(and(eq(reservationClaimTokens.reservationId, params.reservationId), isNull(reservationClaimTokens.usedAt)));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: params.reservationId,
        metadata: { from: locked.status, to: 'cancelled', reason: 'guest_cancelled_unpaid', origin: CHANGE_ORIGIN.GUEST, changes: [{ field: 'status', from: locked.status, to: 'cancelled' }] },
      });
      return [updated, locked] as const;
    }));
    if (!row) return { changed: false };
    await this.syncCouponWithStatus({ tenantId: params.tenantId, before, after: row });
    return { changed: true };
  }

  // Days held by confirmed reservations on the spaces of the package(s) (pending ones hold nothing). `to` is exclusive.
  listBookedRanges(params: { readonly tenantId: string; readonly from: string; readonly to: string; readonly packageId?: string }): Promise<BookedRange[]> {
    return listBookedRangesBySpaces({ database: this.database, ...params });
  }

  async listForGuest(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<ReservationRow[]> {
    return this.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId)))
      .orderBy(desc(reservations.createdAt));
  }

  async findRow(params: TenantReservation): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  // Lowering the head count below the companions already listed would leave a list the booking cannot hold.
  private async ensureRoomForCompanions(params: { readonly reservationId: string; readonly party: Party }): Promise<void> {
    const rows = await listCompanionRows({ executor: this.database, reservationId: params.reservationId });
    const adultSlots = params.party.adults - 1;
    const hasAdultOverflow = rows.some((row) => row.ageGroup === 'adult' && slotOfPosition(row) >= adultSlots);
    const hasChildOverflow = rows.some((row) => row.ageGroup === 'child' && slotOfPosition(row) >= params.party.children);
    if (hasAdultOverflow || hasChildOverflow) {
      throw new ValidationError(`Há ${rows.length} acompanhantes nesta reserva: remova alguns antes de reduzir as pessoas`, { field: hasChildOverflow ? 'children' : 'adults' });
    }
  }

  async toView(params: { readonly tenantId: string; readonly row: ReservationRow; readonly executor: DatabaseExecutor }): Promise<ReservationView> {
    return (await this.toViews({ tenantId: params.tenantId, rows: [params.row], executor: params.executor }))[0] as ReservationView;
  }

  private async toViews(params: { tenantId: string; rows: readonly ReservationRow[]; executor?: DatabaseExecutor }): Promise<ReservationView[]> {
    const executor = params.executor ?? this.database;
    const contactIds = params.rows.map((row) => row.contactId).filter((id): id is string => id !== null);
    // The conversation is the WhatsApp module session of the contact's number.
    const conversationRows = contactIds.length === 0 ? [] : await executor
      .selectDistinctOn([contacts.id], { id: sessions.id, contactId: contacts.id }).from(contacts)
      .innerJoin(sessions, and(eq(sessions.companyId, contacts.tenantId), sql`${canonicalPhoneSql(sessions.whatsappNumber)} = ${canonicalPhoneSql(contacts.phone)}`))
      .where(and(eq(contacts.tenantId, params.tenantId), inArray(contacts.id, contactIds)))
      .orderBy(contacts.id, desc(sessions.updatedAt));
    const conversationByContact = new Map(conversationRows.map((row) => [row.contactId, row.id]));
    const companionsByReservation = await countCompanionsByReservation({ executor, reservationIds: params.rows.map((row) => row.id) });
    const addonsByReservation = await listAddonsByReservation({ executor, reservationIds: params.rows.map((row) => row.id) });
    const companyRowIds = params.rows.filter((row) => row.billingKind === BILLING_KIND.COMPANY).map((row) => row.id);
    const documentsByReservation = await listMaskedDocumentsByReservation({ executor, reservationIds: companyRowIds });
    const origins = await this.describeOrigins?.(params.rows.flatMap((row) => (row.attributionId ? [row.attributionId] : [])));
    return params.rows.map((row) => toReservationView({
      origin: (row.attributionId ? origins?.get(row.attributionId) : undefined) ?? null,
      row, conversationId: row.contactId ? conversationByContact.get(row.contactId) ?? null : null, phoneFormatted: formatPhone(row.guestPhone),
      companionsCount: companionsByReservation.get(row.id) ?? 0, companionDocumentsMasked: documentsByReservation.get(row.id) ?? [], addons: addonsByReservation.get(row.id) ?? [],
    }));
  }
}

function resolveGender(value: string | null | undefined): Gender | null {
  if (value === null || value === undefined) return null;
  if (!isGender(value)) throw new ValidationError('Gênero inválido', { field: 'bookerGender' });
  return value;
}

function welcomeColumns(input: ReservationInput) {
  return resolveWelcome(input);
}

// The panel form always sends the welcome fields; a guest-area or older caller that sends none keeps what is stored.
function welcomeUpdate(params: { readonly input: ReservationInput; readonly before: ReservationRow }): Partial<Welcome> & { readonly bookerGender?: string | null; readonly bookerBirthDate?: string | null } {
  const { input, before } = params;
  const isSent = [input.occasionKind, input.occasionNote, input.occasionDate, input.lovesNote, input.bookerGender, input.bookerBirthDate].some((value) => value !== undefined);
  if (!isSent) return {};
  const welcome = resolveWelcome({
    occasionKind: input.occasionKind === undefined ? before.occasionKind : input.occasionKind,
    occasionNote: input.occasionNote === undefined ? before.occasionNote : input.occasionNote,
    occasionDate: input.occasionDate === undefined ? before.occasionDate : input.occasionDate,
    lovesNote: input.lovesNote === undefined ? before.lovesNote : input.lovesNote,
  });
  return {
    ...welcome, bookerGender: input.bookerGender === undefined ? before.bookerGender : resolveGender(input.bookerGender),
    bookerBirthDate: input.bookerBirthDate === undefined ? before.bookerBirthDate : resolveBirthDate({ value: input.bookerBirthDate }),
  };
}

function holdColumns(hold: ReservationHoldTerms) {
  return {
    status: 'awaiting_payment', holdExpiresAt: hold.holdExpiresAt, paymentTotalCents: hold.paymentTotalCents, depositCents: hold.depositCents,
    balanceCents: hold.balanceCents, balanceDueOn: hold.balanceDueOn, paymentMethod: hold.paymentMethod, securityDepositCents: hold.securityDepositCents,
  };
}

function billingColumns(billing: ResolvedBilling | undefined) {
  if (!billing) return {};
  return {
    billingKind: BILLING_KIND.COMPANY, billingCnpj: billing.cnpj, billingLegalName: billing.legalName, billingTradeName: billing.tradeName,
    billingCnpjStatus: billing.cnpjStatus, billingCnpjVerified: billing.isCnpjVerified, billingAddress: billing.address,
  };
}

// A stay needs a departure after the arrival; an event is a single day (no departure) or ends no earlier than it starts.
function ensureDateOrder(input: ReservationInput): void {
  if (input.kind === 'lodging' && (!input.checkOut || input.checkOut <= input.checkIn)) throw new ValidationError('A saída precisa ser depois da entrada');
  if (input.kind === 'event' && input.checkOut && input.checkOut < input.checkIn) throw new ValidationError('A saída precisa ser depois da entrada');
}

const RESERVATION_SORT_COLUMNS = {
  code: reservations.code, guestName: reservations.guestName, kind: reservations.kind, checkIn: reservations.checkIn,
  guests: reservations.guests, channel: reservations.channel, status: reservations.status, createdAt: reservations.createdAt,
} as const;

function buildFilters(params: ListReservationsParams): SQL[] {
  const conditions: SQL[] = [eq(reservations.tenantId, params.tenantId)];
  conditions.push(...anyOf(reservations.status, params.status), ...anyOf(reservations.channel, params.channel));
  conditions.push(...anyOf(reservations.kind, params.kind), ...anyOf(reservations.billingKind, params.billing));
  conditions.push(...dateColumnInRange(reservations.checkIn, params));
  const searchCondition = buildSearchCondition({ search: params.search, textColumns: [reservations.guestName, reservations.code, reservations.billingTradeName, reservations.billingLegalName], phoneColumn: reservations.guestPhone });
  if (searchCondition) conditions.push(searchCondition);
  return conditions;
}
