// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EmailLogo } from '@adatechnology/notification-contracts';
import type { NotificationModule } from '@adatechnology/notification-module';
import { and, eq, sql } from 'drizzle-orm';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, contacts, reservations } from '@/infra/database/schema';
import { findGuestAccountIds } from '@/modules/guests/existingGuestAccount';
import { CLAIM_CHANNEL, type ReservationClaimsService } from '@/modules/guests/reservationClaims.service';
import { joinSitePath } from '@/modules/site/sitePath';
import type { StaffListItem } from '@/modules/staff/staffUsers.service';
import { STAFF_ROLE, STAFF_STATUS } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { formatMoney } from '@/shared/text/formatters';

import {
  CALENDAR_ATTACHMENT_VARIABLE, INVOICE_PDF_ATTACHMENT_VARIABLE, INVOICE_XML_ATTACHMENT_VARIABLE, LOGO_ATTACHMENT_VARIABLE, LOGO_CONTENT_ID, MAIL_CATEGORY, MAIL_CHANNEL, MAIL_TEMPLATE_KEY, type MailTemplateKey,
} from './mail.constant';
import { MAIL_ASSET_KIND, buildMailAssetUrl } from './mailAssets';
import { RESENT_FROM_FIELD } from './messageHistory.constant';
import type { ResendOriginal } from './messageHistory.service';
import { isDemoPhoneNumber } from './demoRecipients';
import { isNotificationDedupeConflict } from './dedupeConflict';
import { findMailAddress } from './mailAddress';
import { describeHoldPayment } from './mailPaymentDetails';
import { buildGoogleCalendarLink, buildOutlookCalendarLink, describeCalendarEvent } from './reservationCalendarLinks';
import { buildMailContact, buildSystemHtmlVariables, placeUrlOf, safeBrandColor, type MailButton } from './mailLayout';
import { createMailRecipientResolver } from './mailRecipients';
import { describeAccountInvite, describeDay, describeDayAtTime, describeDayRange, describeValidUntil, mailTextsOf, toMailLocale } from './mailText';

const logger = createLogger('mail');
const ACCOUNT_PAGE_PATH = '/conta';
const MENU_PAGE_PATH = '/cardapio';
// Guest e-mails that carry the way into the guest area (the "create your password" link while the account has none).
const ACCOUNT_ACCESS_TEMPLATES: ReadonlySet<string> = new Set([MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, MAIL_TEMPLATE_KEY.GUEST_PAYMENT_CONFIRMING]);
const PANEL_ROUTE_PATH = '/painel/reservas';
const RECIPIENT_STAFF_ROLES: readonly string[] = [STAFF_ROLE.OWNER, STAFF_ROLE.MANAGER];
// Booking mails (new pre-booking, guest reschedule) also reach the front desk, who answers the guests.
export const BOOKING_STAFF_ROLES: readonly string[] = [STAFF_ROLE.OWNER, STAFF_ROLE.MANAGER, STAFF_ROLE.FRONT_DESK];
const LOGO_FILENAME = 'logo.png';
const RESEND_DROPPED_KEYS: ReadonlySet<string> = new Set(['tenantName', 'logoHtml', 'buttonHtml', 'footerHtml', 'summaryCardHtml', 'mealsOfferHtml', RESENT_FROM_FIELD]);

type StaffDirectory = { list(tenantId: string): Promise<readonly StaffListItem[]> };

export type MailSendParams = {
  readonly tenantId: string;
  readonly recipientId: string;
  readonly templateKey: MailTemplateKey;
  readonly category: (typeof MAIL_CATEGORY)[keyof typeof MAIL_CATEGORY];
  readonly variables: Readonly<Record<string, string>>;
  readonly buttons?: readonly MailButton[];
  readonly dedupeKey: string;
  readonly withCalendarOfReservation?: string;
  // The authorized note's files (short-lived signed links, like the .ics): the XML always, the PDF when it was drawn.
  readonly withInvoiceFiles?: { readonly invoiceId: string; readonly hasPdf: boolean };
  readonly locale?: SiteLocale;
  // Resend of an earlier message: keeps its button and points back to it.
  readonly buttonHtml?: string;
  readonly resentFrom?: string;
};

export type MailServiceDependencies = {
  readonly database: Database;
  readonly notification: NotificationModule;
  readonly tenants: TenantsService;
  readonly staff: StaffDirectory;
  readonly environment: Environment;
  // The e-mail button carries a single-use link that ties the reservation to the account the guest creates (or opens).
  readonly claims: ReservationClaimsService;
  // "a partir de R$ …" of the booked package, when it has a price; best effort.
  // The meals line of the confirmation e-mail (the text edited in Robô → Textos); undefined when the company has no menu.
  readonly describeMealsOffer?: (params: { readonly tenantId: string; readonly menuUrl: string; readonly guestAreaUrl: string }) => Promise<string | undefined>;
  readonly describePackagePrice?: (params: { readonly tenantId: string; readonly packageId: string; readonly locale: SiteLocale }) => Promise<string | undefined>;
  // The header drawing as it goes in the e-mail (PNG) and its display size, so the image keeps its proportion.
  readonly findLogo: (params: { readonly tenantId: string }) => Promise<{ readonly mime: string; readonly width: number; readonly height: number } | undefined>;
};

export type GuestReservationMailParams = {
  readonly tenantId: string; readonly reservationId: string; readonly templateKey: MailTemplateKey; readonly extra?: (locale: SiteLocale) => Record<string, string>; readonly dedupeSuffix: string;
  readonly buttons?: 'location' | 'account' | 'review' | 'invite' | 'rebook';
  // Sends only while the reservation is still in this status (a reopened hold must not get the "expired" notice).
  readonly onlyIfStatus?: string;
  readonly withInvoiceFiles?: { readonly invoiceId: string; readonly hasPdf: boolean };
};

export function describeReservationDates(row: { readonly checkIn: string; readonly checkOut: string | null; readonly reservedTime: string | null }, locale?: SiteLocale): string {
  if (row.reservedTime) return describeDayAtTime({ isoDate: row.checkIn, time: row.reservedTime, locale });
  return row.checkOut && row.checkOut !== row.checkIn ? describeDayRange({ from: row.checkIn, to: row.checkOut, locale }) : describeDay({ isoDate: row.checkIn, locale });
}

// Sends through the notification module (template, dedupe, preferences, suppression, delivery history); this class only fills the variables.
const CALENDAR_TEMPLATES: ReadonlySet<string> = new Set([MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, MAIL_TEMPLATE_KEY.GUEST_RESERVATION_RESCHEDULED, MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED]);

export class MailService {
  private readonly ensuredTenants = new Set<string>();
  // Set by the guest password service (it sends through this class): the "create your password" link of a guest account, undefined when it already has one.
  passwordSetupLinkOf?: (params: { readonly tenantId: string; readonly guestId: string; readonly email: string }) => Promise<string | undefined>;
  private readonly recipients: ReturnType<typeof createMailRecipientResolver>;

  constructor(private readonly dependencies: MailServiceDependencies) {
    this.recipients = createMailRecipientResolver(dependencies.database);
  }

  async sendGuestReservationMail(params: GuestReservationMailParams): Promise<void> {
    await this.safely('guest reservation mail', () => this.sendGuestReservationMailOrThrow(params));
  }

  // For a caller that retries (a job): a mail that cannot be queued rejects instead of being logged; the dedupe key keeps the retry from sending twice, and losing a concurrent race on that key counts as queued.
  async sendGuestReservationMailOrThrow(params: GuestReservationMailParams): Promise<void> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId)));
    if (!row) throw new NotFoundError('Reserva');
    if (!row.guestEmail || isDemoPhoneNumber(row.guestPhone)) return;
    if (params.onlyIfStatus && row.status !== params.onlyIfStatus) return;
    const dedupeKey = `mail:${params.templateKey}:${row.id}:${params.dedupeSuffix}`;
    // Two settlements of one reservation can reach here at once: each would issue a password link, the second voiding the first, and the mail that wins the dedupe key could carry the voided one.
    // One at a time per mail, the repeat then finds the first already queued and stops before issuing anything.
    await this.withMailLock({ tenantId: params.tenantId, dedupeKey, work: () => this.queueGuestReservationMail({ params, row, dedupeKey }) });
  }

  // Same company and mail, same lock across processes (api and worker both settle payments); the work uses the other connections of the pool.
  private async withMailLock(params: { readonly tenantId: string; readonly dedupeKey: string; readonly work: () => Promise<void> }): Promise<void> {
    await this.dependencies.database.transaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`mail:${params.tenantId}:${params.dedupeKey}`}, 0))`);
      await params.work();
    });
  }

  private async queueGuestReservationMail(params: { readonly params: GuestReservationMailParams; readonly row: typeof reservations.$inferSelect; readonly dedupeKey: string }): Promise<void> {
    const { params: mail, row, dedupeKey } = params;
    if (!row.guestEmail) return;
    // A repeat of a mail already queued stops here: building it again would issue a new password link and void the one already sent.
    if (await this.isAlreadyQueued({ tenantId: mail.tenantId, dedupeKey })) return;
    const tenant = await this.dependencies.tenants.findById(mail.tenantId);
    const locale = await this.localeOf({ tenantId: mail.tenantId, recipientId: row.id });
    const texts = mailTextsOf(locale);
    const settings = tenant.siteSettings;
    const buttons: MailButton[] = [];
    // A reservation waiting for payment: the first button opens its payment page with no sign-in (signed link, valid until the deadline to pay, only for this reservation).
    const payLink = mail.templateKey === MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED && row.status === 'awaiting_payment'
      ? this.dependencies.claims.buildPaymentLink({ reservationId: row.id, code: row.code, holdExpiresAt: row.holdExpiresAt }) : undefined;
    if (payLink) buttons.push({ label: 'Pagar agora', url: payLink });
    const placeUrl = placeUrlOf(settings.location);
    // The confirmation (and the "approved, waiting to clear" notice, which can take days for a card) opens the way into the guest area first: the guest of an account with no password gets the single-use link to create it.
    // Every other guest e-mail (but the expired hold's) also turns its account button into "create your password" while the account has none: only e-mail links do this.
    const access = mail.buttons === 'rebook' ? undefined
      : ACCOUNT_ACCESS_TEMPLATES.has(mail.templateKey) ? await this.confirmationAccess({ row, locale }) : await this.passwordSetupAccess({ row, locale });
    if (access?.isPrimary) buttons.push(access.button);
    if (mail.buttons === 'location' && placeUrl) buttons.push({ label: 'Como chegar', url: placeUrl });
    // The confirmation also offers the web calendars (template links, no OAuth); the .ics attachment keeps serving Apple and the others.
    if (mail.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED) {
      const place = [tenant.name, settings.cityLabel?.trim()].filter(Boolean).join(', ');
      const event = { code: row.code, title: `${tenant.name} · ${row.packageName ?? texts.reservationFallback}`, description: describeCalendarEvent({ code: row.code, guests: row.guests, locale }), location: place, checkIn: row.checkIn, checkOut: row.checkOut, reservedTime: row.reservedTime };
      buttons.push({ label: 'Adicionar ao Google Agenda', url: buildGoogleCalendarLink(event) }, { label: 'Adicionar ao Outlook', url: buildOutlookCalendarLink(event) });
    }
    if (mail.buttons === 'review' && settings.reviewUrl) buttons.push({ label: 'Avaliar a estadia', url: settings.reviewUrl });
    const invite = mail.buttons === 'invite' && !access ? await this.buildAccountButton({ tenantId: mail.tenantId, email: row.guestEmail, phone: row.guestPhone, reservation: row }) : undefined;
    if (mail.buttons === 'rebook') buttons.push({ label: 'Reservar novamente', url: this.siteUrl('/') });
    else if (access && !access.isPrimary) buttons.push(access.button);
    else if (!access) buttons.push(invite?.button ?? { label: 'Ver minha conta', url: this.siteUrl(`${ACCOUNT_PAGE_PATH}?reserva=${encodeURIComponent(row.code)}`) });
    const priceFromText = row.packageId && mail.templateKey !== MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED && mail.templateKey !== MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED
      ? await this.dependencies.describePackagePrice?.({ tenantId: mail.tenantId, packageId: row.packageId, locale }).catch(() => undefined) : undefined;
    // The meals line is the company's own text (Robô → Textos), written in Portuguese: other languages leave it out until it has translations.
    const mealsOfferText = mail.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED && row.kind === 'lodging' && locale === 'pt-BR'
      ? await this.dependencies.describeMealsOffer?.({ tenantId: mail.tenantId, menuUrl: this.siteUrl(MENU_PAGE_PATH), guestAreaUrl: this.siteUrl(ACCOUNT_PAGE_PATH) }).catch(() => undefined) : undefined;
    const variables = {
      ...(priceFromText ? { priceFromText } : {}), ...(mealsOfferText ? { mealsOfferText } : {}),
      ...(access?.text ? { accountInviteText: access.text } : {}),
      ...(invite ? { accountInviteText: describeAccountInvite({ kind: 'reservation', hasAccount: invite.hasAccount, isLinked: invite.isLinked, code: row.code, locale }) } : {}),
      ...(mail.templateKey === MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED ? describeHoldPayment({ row, locale, pixDiscountPercent: resolveBookingRules(settings.bookingRules).pixDiscountPercent }) : {}),
      ...(mail.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED ? { menuUrl: this.siteUrl(MENU_PAGE_PATH), guestAreaUrl: this.siteUrl(ACCOUNT_PAGE_PATH) } : {}),
      guestFirstName: row.guestName.trim().split(/\s+/)[0] ?? row.guestName, guestName: row.guestName, reservationCode: row.code,
      reservationDates: describeReservationDates(row, locale), packageName: row.packageName ?? texts.reservationFallback, guestsCount: String(row.guests), ...mail.extra?.(locale),
    };
    try {
      await this.send({
        tenantId: mail.tenantId, recipientId: row.id, templateKey: mail.templateKey, category: MAIL_CATEGORY.GUEST, variables, buttons, locale,
        dedupeKey,
        // The same .ics (same UID) goes again with the new dates or as a cancellation, so the copy the guest saved by file is updated or removed.
        ...(CALENDAR_TEMPLATES.has(mail.templateKey) ? { withCalendarOfReservation: row.id } : {}),
        ...(mail.withInvoiceFiles ? { withInvoiceFiles: mail.withInvoiceFiles } : {}),
      });
    } catch (error: unknown) {
      if (!isNotificationDedupeConflict(error)) throw error;
    }
  }

  private async isAlreadyQueued(params: { readonly tenantId: string; readonly dedupeKey: string }): Promise<boolean> {
    const rows = await this.dependencies.database.execute(sql`SELECT 1 FROM notification.notifications WHERE company_id = ${params.tenantId} AND dedupe_key = ${params.dedupeKey} LIMIT 1`) as unknown as unknown[];
    return rows.length > 0;
  }

  // The receipt of an advance order, to the e-mail the orderer gave (site table / stay orders and the robot), with the button to create or open the guest account.
  async sendGuestOrderMail(params: { readonly tenantId: string; readonly orderId: string }): Promise<void> {
    await this.safely('guest order mail', async () => {
      const [found] = await this.dependencies.database.select({ order: advanceOrders, phone: contacts.phone }).from(advanceOrders)
        .innerJoin(contacts, eq(contacts.id, advanceOrders.contactId))
        .where(and(eq(advanceOrders.id, params.orderId), eq(advanceOrders.tenantId, params.tenantId)));
      if (!found) throw new NotFoundError('Pedido');
      const { order } = found;
      if (!order.guestEmail || isDemoPhoneNumber(found.phone)) return;
      const locale = toMailLocale(order.locale);
      const items = await this.dependencies.database.select().from(advanceOrderItems).where(eq(advanceOrderItems.orderId, order.id));
      const [stay] = order.reservationId
        ? await this.dependencies.database.select({ id: reservations.id, guestAccountId: reservations.guestAccountId }).from(reservations)
          .where(and(eq(reservations.id, order.reservationId), eq(reservations.tenantId, params.tenantId)))
        : [];
      const invite = await this.buildAccountButton({ tenantId: params.tenantId, email: order.guestEmail, phone: found.phone, ...(stay ? { reservation: stay } : {}) });
      await this.send({
        tenantId: params.tenantId, recipientId: order.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_ORDER_RECEIVED, category: MAIL_CATEGORY.GUEST, locale, buttons: [invite.button],
        variables: {
          guestFirstName: order.customerName.trim().split(/\s+/)[0] ?? order.customerName, orderCode: order.code, orderDates: describeDayAtTime({ isoDate: order.scheduledFor, time: order.scheduledTime, locale }),
          guestsCount: String(order.people), orderItemsText: items.map((item) => `${item.quantity}x ${item.name}`).join(' · '), orderTotalText: formatMoney(order.totalCents),
          accountInviteText: describeAccountInvite({ kind: 'order', hasAccount: invite.hasAccount, isLinked: invite.isLinked, code: order.code, locale }),
        },
        dedupeKey: `mail:${MAIL_TEMPLATE_KEY.GUEST_ORDER_RECEIVED}:${order.id}`,
      });
    });
  }

  // What the confirmation offers to enter the guest area: the account of the booking with no password gets the link to create it (72 hours, single use);
  // no account yet, the invitation to create one with this e-mail; an account with a password, just the way in.
  private async confirmationAccess(params: { readonly row: typeof reservations.$inferSelect; readonly locale: SiteLocale }): Promise<{ readonly button: MailButton; readonly isPrimary: boolean; readonly text?: string } | undefined> {
    const { row, locale } = params;
    if (!row.guestEmail) return undefined;
    const texts = mailTextsOf(locale);
    if (row.guestAccountId) {
      const link = await this.passwordSetupLinkOf?.({ tenantId: row.tenantId, guestId: row.guestAccountId, email: row.guestEmail }).catch(() => undefined);
      if (link) return { button: { label: 'Criar minha senha', url: link }, isPrimary: true, text: texts.accountInvite.setPassword.replace('{code}', row.code) };
      return { button: { label: 'Acessar minha área', url: this.siteUrl(`${ACCOUNT_PAGE_PATH}?reserva=${encodeURIComponent(row.code)}`) }, isPrimary: false };
    }
    const invite = await this.buildAccountButton({ tenantId: row.tenantId, email: row.guestEmail, phone: row.guestPhone, reservation: row });
    return { button: invite.button, isPrimary: !invite.hasAccount, text: describeAccountInvite({ kind: 'reservation', hasAccount: invite.hasAccount, isLinked: invite.isLinked, code: row.code, locale }) };
  }

  // The single-use "create your password" button of a booking whose account has no password yet; undefined otherwise (the e-mail keeps its usual button).
  private async passwordSetupAccess(params: { readonly row: typeof reservations.$inferSelect; readonly locale: SiteLocale }): Promise<{ readonly button: MailButton; readonly isPrimary: boolean; readonly text?: string } | undefined> {
    const { row, locale } = params;
    if (!row.guestEmail || !row.guestAccountId) return undefined;
    const link = await this.passwordSetupLinkOf?.({ tenantId: row.tenantId, guestId: row.guestAccountId, email: row.guestEmail }).catch(() => undefined);
    if (!link) return undefined;
    return { button: { label: 'Criar minha senha', url: link }, isPrimary: true, text: mailTextsOf(locale).accountInvite.setPassword.replace('{code}', row.code) };
  }

  // "Criar minha conta" until the address has an account, then "Acessar minha área". A reservation not yet on an account travels in the link as a single-use claim; the site opens sign-up with the address filled in.
  // Only people with no account yet are invited to create one; whoever has one (by e-mail or phone) just gets the way into the guest area.
  private async buildAccountButton(params: { readonly tenantId: string; readonly email: string; readonly phone: string; readonly reservation?: { readonly id: string; readonly code?: string; readonly guestAccountId: string | null } }): Promise<{ readonly button: MailButton; readonly hasAccount: boolean; readonly isLinked: boolean }> {
    const { claims, database } = this.dependencies;
    const hasAccount = Boolean(params.reservation?.guestAccountId) || (await findGuestAccountIds({ executor: database, tenantId: params.tenantId, email: params.email, phone: params.phone })).length > 0;
    const isLinked = Boolean(params.reservation?.guestAccountId);
    // An account exists but this booking is not on it: the owner links it after logging in, with the same single-use claim.
    if (hasAccount && (isLinked || !params.reservation)) return { hasAccount, isLinked, button: { label: 'Acessar minha área', url: this.siteUrl(params.reservation?.code ? `${ACCOUNT_PAGE_PATH}?reserva=${encodeURIComponent(params.reservation.code)}` : ACCOUNT_PAGE_PATH) } };
    const token = params.reservation ? await claims.issue({ tenantId: params.tenantId, reservationId: params.reservation.id, channel: CLAIM_CHANNEL.EMAIL }) : undefined;
    return { hasAccount, isLinked, button: { label: hasAccount ? 'Acessar minha área' : 'Criar minha conta', url: claims.buildAccountLink({ token, email: params.email, mode: hasAccount ? 'enter' : 'create' }) } };
  }

  // The coupon the visitor already saw on screen, by e-mail. The lead id is the recipient (see mailRecipients) and the dedupe key, so a repeat request never queues a second one.
  async sendCouponMail(params: { readonly tenantId: string; readonly leadId: string; readonly name: string | null; readonly couponCode: string; readonly discountPercent: number; readonly validTo: string | null; readonly terms: string }): Promise<void> {
    await this.safely('coupon mail', () => this.send({
      tenantId: params.tenantId, recipientId: params.leadId, templateKey: MAIL_TEMPLATE_KEY.GUEST_CAMPAIGN_COUPON, category: MAIL_CATEGORY.GUEST,
      variables: {
        guestFirstName: params.name?.trim().split(/\s+/)[0] ?? mailTextsOf(undefined).friendFallback, couponCode: params.couponCode, discountPercent: String(params.discountPercent),
        validUntilText: params.validTo ? describeValidUntil({ isoDate: params.validTo, locale: undefined }) : '', termsText: params.terms,
      },
      buttons: [{ label: 'Reservar com desconto', url: this.siteUrl('/') }], dedupeKey: `mail:${MAIL_TEMPLATE_KEY.GUEST_CAMPAIGN_COUPON}:${params.leadId}`,
    }));
  }

  // Owners and managers unless `roles` says otherwise; each one can opt out in their notification preferences (category mail_staff).
  async sendStaffMail(params: { readonly tenantId: string; readonly templateKey: MailTemplateKey; readonly roles?: readonly string[]; readonly variables: Record<string, string>; readonly dedupeKey: string; readonly buttonLabel?: string; readonly panelPath?: string }): Promise<void> {
    await this.safely('staff mail', async () => {
      const recipients = (await this.dependencies.staff.list(params.tenantId)).filter((member) => member.status === STAFF_STATUS.ACTIVE && (params.roles ?? RECIPIENT_STAFF_ROLES).includes(member.role));
      const buttons = params.buttonLabel ? [{ label: params.buttonLabel, url: `${this.dependencies.environment.PANEL_ORIGIN.replace(/\/$/, '')}${params.panelPath ?? PANEL_ROUTE_PATH}` }] : [];
      const results = await Promise.allSettled(recipients.map((member) => this.send({
        tenantId: params.tenantId, recipientId: member.id, templateKey: params.templateKey, category: MAIL_CATEGORY.STAFF,
        variables: params.variables, buttons, dedupeKey: `${params.dedupeKey}:${member.id}`,
      })));
      for (const result of results) if (result.status === 'rejected') logger.warn('staff mail not queued', { error: describeError(result.reason) });
    });
  }

  async sendAccountMail(params: { readonly tenantId: string; readonly recipientId: string; readonly templateKey: MailTemplateKey; readonly variables: Record<string, string>; readonly button: MailButton; readonly dedupeKey: string }): Promise<void> {
    await this.safely('account mail', () => this.send({
      tenantId: params.tenantId, recipientId: params.recipientId, templateKey: params.templateKey, category: MAIL_CATEGORY.ACCOUNT,
      variables: params.variables, buttons: [params.button], dedupeKey: params.dedupeKey,
    }));
  }

  // Guest-facing notice tied to the guest account (not to a reservation); the address is resolved by the module at delivery.
  async sendGuestAccountNotice(params: { readonly tenantId: string; readonly accountId: string; readonly templateKey: MailTemplateKey; readonly variables: Record<string, string>; readonly buttons: readonly MailButton[]; readonly dedupeKey: string }): Promise<void> {
    await this.safely('guest account notice', () => this.send({
      tenantId: params.tenantId, recipientId: params.accountId, templateKey: params.templateKey, category: MAIL_CATEGORY.GUEST,
      variables: params.variables, buttons: params.buttons, dedupeKey: params.dedupeKey,
    }));
  }

  // A new attempt linked to the original: the model and the brand are read now, the idempotency key belongs to this attempt only.
  async resend(params: { readonly tenantId: string; readonly original: ResendOriginal; readonly attemptNumber: number }): Promise<void> {
    const { original } = params;
    const kept = Object.fromEntries(Object.entries(original.payload).filter(([key, value]) => typeof value === 'string' && !RESEND_DROPPED_KEYS.has(key)));
    await this.send({
      tenantId: params.tenantId, recipientId: original.recipientId, templateKey: original.templateKey as MailTemplateKey, category: original.category as MailSendParams['category'],
      variables: kept as Record<string, string>, ...(typeof original.payload['buttonHtml'] === 'string' ? { buttonHtml: original.payload['buttonHtml'] } : {}),
      dedupeKey: `resend:${original.notificationId}:${params.attemptNumber}`, resentFrom: original.notificationId,
      ...(original.payload[CALENDAR_ATTACHMENT_VARIABLE] ? { withCalendarOfReservation: original.recipientId } : {}),
    });
  }

  siteUrl(path: string): string {
    const { environment } = this.dependencies;
    return `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${joinSitePath({ basePath: environment.SITE_BASE_PATH, path })}`;
  }

  async send(params: MailSendParams): Promise<void> {
    const { notification, tenants, environment } = this.dependencies;
    await this.ensureTemplates(params.tenantId);
    const locale = params.locale ?? await this.localeOf({ tenantId: params.tenantId, recipientId: params.recipientId });
    const tenant = await tenants.findById(params.tenantId);
    const brandColor = safeBrandColor(tenant.siteSettings.theme?.primaryColor);
    const logoImage = await this.dependencies.findLogo({ tenantId: tenant.id }).catch(() => undefined);
    const logoMime = logoImage?.mime;
    const logo: EmailLogo = logoMime ? { kind: 'cid', contentId: LOGO_CONTENT_ID } : { kind: 'initials' };
    const assetBase = { secret: environment.JWT_SECRET, baseUrl: environment.PUBLIC_BASE_URL };
    await notification.useCases.sendNotification.execute({
      companyId: params.tenantId, recipientUserId: params.recipientId, category: params.category, templateKey: params.templateKey, channels: [MAIL_CHANNEL],
      dedupeKey: params.dedupeKey,
      payload: {
        tenantName: tenant.name, ...params.variables,
        ...buildSystemHtmlVariables({
          templateKey: params.templateKey, tenantName: tenant.name, brandColor, logo, logoSize: logoImage ? { width: logoImage.width, height: logoImage.height } : undefined, buttons: params.buttons ?? [], buttonHtml: params.buttonHtml, values: params.variables, locale,
          contact: buildMailContact({ siteSettings: tenant.siteSettings, siteUrl: this.siteUrl('/'), address: await findMailAddress({ database: this.dependencies.database, tenantId: params.tenantId }) }),
        }),
        ...(params.resentFrom ? { [RESENT_FROM_FIELD]: params.resentFrom } : {}),
        ...(logoMime ? { [LOGO_ATTACHMENT_VARIABLE]: { filename: LOGO_FILENAME, contentType: logoMime, contentId: LOGO_CONTENT_ID, url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.LOGO, id: tenant.id }) } } : {}),
        ...(params.withCalendarOfReservation ? { [CALENDAR_ATTACHMENT_VARIABLE]: { filename: 'reserva.ics', contentType: 'text/calendar', url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.CALENDAR, id: params.withCalendarOfReservation }) } } : {}),
        ...(params.withInvoiceFiles ? {
          [INVOICE_XML_ATTACHMENT_VARIABLE]: { filename: 'nfse.xml', contentType: 'application/xml', url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.INVOICE_XML, id: params.withInvoiceFiles.invoiceId }) },
          ...(params.withInvoiceFiles.hasPdf ? { [INVOICE_PDF_ATTACHMENT_VARIABLE]: { filename: 'nfse.pdf', contentType: 'application/pdf', url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.INVOICE_PDF, id: params.withInvoiceFiles.invoiceId }) } } : {}),
        } : {}),
      },
    });
  }

  // The language the module will pick the model in: what the guest used on the site, or Portuguese when the company has no models in it.
  private async localeOf(params: { readonly tenantId: string; readonly recipientId: string }): Promise<SiteLocale> {
    const recipient = await this.recipients.resolve({ userId: params.recipientId, companyId: params.tenantId });
    return toMailLocale(recipient?.locale);
  }

  private async ensureTemplates(tenantId: string): Promise<void> {
    if (this.ensuredTenants.has(tenantId)) return;
    await this.dependencies.notification.useCases.ensureTemplateDefinitions.execute({ companyId: tenantId });
    this.ensuredTenants.add(tenantId);
  }

  // A mail that cannot be queued is logged (no address, no text) and never breaks the booking or login that caused it.
  private async safely(label: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error: unknown) {
      logger.warn(`${label} failed`, { error: describeError(error) });
    }
  }
}
