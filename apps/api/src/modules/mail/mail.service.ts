// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EmailLogo } from '@adatechnology/notification-contracts';
import type { NotificationModule } from '@adatechnology/notification-module';
import { and, eq } from 'drizzle-orm';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, contacts, reservations } from '@/infra/database/schema';
import { findGuestAccountIds } from '@/modules/guests/existingGuestAccount';
import { CLAIM_CHANNEL, type ReservationClaimsService } from '@/modules/guests/reservationClaims.service';
import { joinSitePath } from '@/modules/site/sitePath';
import type { StaffListItem } from '@/modules/staff/staffUsers.service';
import { STAFF_ROLE, STAFF_STATUS } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { formatMoney } from '@/shared/text/formatters';

import {
  CALENDAR_ATTACHMENT_VARIABLE, LOGO_ATTACHMENT_VARIABLE, LOGO_CONTENT_ID, MAIL_CATEGORY, MAIL_CHANNEL, MAIL_TEMPLATE_KEY, type MailTemplateKey,
} from './mail.constant';
import { MAIL_ASSET_KIND, buildMailAssetUrl } from './mailAssets';
import { RESENT_FROM_FIELD } from './messageHistory.constant';
import type { ResendOriginal } from './messageHistory.service';
import { isDemoPhoneNumber } from './demoRecipients';
import { isNotificationDedupeConflict } from './dedupeConflict';
import { findMailAddress } from './mailAddress';
import { buildMailContact, buildSystemHtmlVariables, safeBrandColor, type MailButton } from './mailLayout';
import { createMailRecipientResolver } from './mailRecipients';
import { describeAccountInvite, describeDay, describeDayAtTime, describeDayRange, describeValidUntil, mailTextsOf, toMailLocale } from './mailText';

const logger = createLogger('mail');
const ACCOUNT_PAGE_PATH = '/conta';
const MENU_PAGE_PATH = '/cardapio';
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
  readonly findLogoMime: (params: { readonly tenantId: string; readonly mediaId: string }) => Promise<string | undefined>;
};

export type GuestReservationMailParams = {
  readonly tenantId: string; readonly reservationId: string; readonly templateKey: MailTemplateKey; readonly extra?: (locale: SiteLocale) => Record<string, string>; readonly dedupeSuffix: string;
  readonly buttons?: 'location' | 'account' | 'review' | 'invite' | 'rebook';
  // Sends only while the reservation is still in this status (a reopened hold must not get the "expired" notice).
  readonly onlyIfStatus?: string;
};

export function describeReservationDates(row: { readonly checkIn: string; readonly checkOut: string | null; readonly reservedTime: string | null }, locale?: SiteLocale): string {
  if (row.reservedTime) return describeDayAtTime({ isoDate: row.checkIn, time: row.reservedTime, locale });
  return row.checkOut && row.checkOut !== row.checkIn ? describeDayRange({ from: row.checkIn, to: row.checkOut, locale }) : describeDay({ isoDate: row.checkIn, locale });
}

// Sends through the notification module (template, dedupe, preferences, suppression, delivery history); this class only fills the variables.
export class MailService {
  private readonly ensuredTenants = new Set<string>();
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
    const tenant = await this.dependencies.tenants.findById(params.tenantId);
    const locale = await this.localeOf({ tenantId: params.tenantId, recipientId: row.id });
    const texts = mailTextsOf(locale);
    const settings = tenant.siteSettings;
    const buttons: MailButton[] = [];
    if (params.buttons === 'location' && settings.location?.routeUrl) buttons.push({ label: 'Como chegar', url: settings.location.routeUrl });
    if (params.buttons === 'review' && settings.reviewUrl) buttons.push({ label: 'Avaliar a estadia', url: settings.reviewUrl });
    const invite = params.buttons === 'invite' ? await this.buildAccountButton({ tenantId: params.tenantId, email: row.guestEmail, phone: row.guestPhone, reservation: row }) : undefined;
    if (params.buttons === 'rebook') buttons.push({ label: 'Reservar novamente', url: this.siteUrl('/') });
    else buttons.push(invite?.button ?? { label: 'Ver minha conta', url: this.siteUrl(ACCOUNT_PAGE_PATH) });
    const priceFromText = row.packageId && params.templateKey !== MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED && params.templateKey !== MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED
      ? await this.dependencies.describePackagePrice?.({ tenantId: params.tenantId, packageId: row.packageId, locale }).catch(() => undefined) : undefined;
    // The meals line is the company's own text (Robô → Textos), written in Portuguese: other languages leave it out until it has translations.
    const mealsOfferText = params.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED && row.kind === 'lodging' && locale === 'pt-BR'
      ? await this.dependencies.describeMealsOffer?.({ tenantId: params.tenantId, menuUrl: this.siteUrl(MENU_PAGE_PATH), guestAreaUrl: this.siteUrl(ACCOUNT_PAGE_PATH) }).catch(() => undefined) : undefined;
    const variables = {
      ...(priceFromText ? { priceFromText } : {}), ...(mealsOfferText ? { mealsOfferText } : {}),
      ...(invite ? { accountInviteText: describeAccountInvite({ kind: 'reservation', hasAccount: invite.hasAccount, isLinked: invite.isLinked, code: row.code, locale }) } : {}),
      ...(params.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED ? { menuUrl: this.siteUrl(MENU_PAGE_PATH), guestAreaUrl: this.siteUrl(ACCOUNT_PAGE_PATH) } : {}),
      guestFirstName: row.guestName.trim().split(/\s+/)[0] ?? row.guestName, guestName: row.guestName, reservationCode: row.code,
      reservationDates: describeReservationDates(row, locale), packageName: row.packageName ?? texts.reservationFallback, guestsCount: String(row.guests), ...params.extra?.(locale),
    };
    try {
      await this.send({
        tenantId: params.tenantId, recipientId: row.id, templateKey: params.templateKey, category: MAIL_CATEGORY.GUEST, variables, buttons, locale,
        dedupeKey: `mail:${params.templateKey}:${row.id}:${params.dedupeSuffix}`,
        ...(params.templateKey === MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED ? { withCalendarOfReservation: row.id } : {}),
      });
    } catch (error: unknown) {
      if (!isNotificationDedupeConflict(error)) throw error;
    }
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

  // "Criar minha conta" until the address has an account, then "Acessar minha área". A reservation not yet on an account travels in the link as a single-use claim; the site opens sign-up with the address filled in.
  // Only people with no account yet are invited to create one; whoever has one (by e-mail or phone) just gets the way into the guest area.
  private async buildAccountButton(params: { readonly tenantId: string; readonly email: string; readonly phone: string; readonly reservation?: { readonly id: string; readonly guestAccountId: string | null } }): Promise<{ readonly button: MailButton; readonly hasAccount: boolean; readonly isLinked: boolean }> {
    const { claims, database } = this.dependencies;
    const hasAccount = Boolean(params.reservation?.guestAccountId) || (await findGuestAccountIds({ executor: database, tenantId: params.tenantId, email: params.email, phone: params.phone })).length > 0;
    const isLinked = Boolean(params.reservation?.guestAccountId);
    // An account exists but this booking is not on it: the owner links it after logging in, with the same single-use claim.
    if (hasAccount && (isLinked || !params.reservation)) return { hasAccount, isLinked, button: { label: 'Acessar minha área', url: this.siteUrl(ACCOUNT_PAGE_PATH) } };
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
    const logoMediaId = tenant.siteSettings.brand?.lightId ?? tenant.siteSettings.brand?.logoId;
    const logoMime = logoMediaId ? await this.dependencies.findLogoMime({ tenantId: tenant.id, mediaId: logoMediaId }) : undefined;
    const logo: EmailLogo = logoMime ? { kind: 'cid', contentId: LOGO_CONTENT_ID } : { kind: 'initials' };
    const assetBase = { secret: environment.JWT_SECRET, baseUrl: environment.PUBLIC_BASE_URL };
    await notification.useCases.sendNotification.execute({
      companyId: params.tenantId, recipientUserId: params.recipientId, category: params.category, templateKey: params.templateKey, channels: [MAIL_CHANNEL],
      dedupeKey: params.dedupeKey,
      payload: {
        tenantName: tenant.name, ...params.variables,
        ...buildSystemHtmlVariables({
          templateKey: params.templateKey, tenantName: tenant.name, brandColor, logo, buttons: params.buttons ?? [], buttonHtml: params.buttonHtml, values: params.variables, locale,
          contact: buildMailContact({ siteSettings: tenant.siteSettings, siteUrl: this.siteUrl('/'), address: await findMailAddress({ database: this.dependencies.database, tenantId: params.tenantId }) }),
        }),
        ...(params.resentFrom ? { [RESENT_FROM_FIELD]: params.resentFrom } : {}),
        ...(logoMime ? { [LOGO_ATTACHMENT_VARIABLE]: { filename: LOGO_FILENAME, contentType: logoMime, contentId: LOGO_CONTENT_ID, url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.LOGO, id: tenant.id }) } } : {}),
        ...(params.withCalendarOfReservation ? { [CALENDAR_ATTACHMENT_VARIABLE]: { filename: 'reserva.ics', contentType: 'text/calendar', url: buildMailAssetUrl({ ...assetBase, kind: MAIL_ASSET_KIND.CALENDAR, id: params.withCalendarOfReservation }) } } : {}),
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
