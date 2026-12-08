// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeEmailHtml, renderEmailLogoHtml, type EmailLogo } from '@adatechnology/notification-contracts';

import type { SiteSettings } from '@/infra/database/schema';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import {
  EMAIL_FONT, readableTextOn, renderEmailButton, renderEmailRawLink, renderEmailSummaryCard, renderEmailTable, renderEmailTextLinks, safeHttpUrl,
  type EmailLink, type EmailPill, type EmailSummaryRow,
} from './emailBlocks';
import { MAIL_TEMPLATE_KEY } from './mail.constant';
import { describePeople, localizeButtonLabel, mailTextsOf, type MailTexts } from './mailText';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_BRAND_COLOR = '#2f5d4a';
const ADA_URL = 'https://adatechnology.com.br';
const WHATSAPP_PREFIX_LENGTH = 2;
const WHATSAPP_AREA_CODE_LENGTH = 2;

export type MailKind = 'guest' | 'staff' | 'account';
export type MailButton = { readonly label: string; readonly url: string };
export type MailContact = {
  readonly locationText?: string | undefined;
  readonly addressText?: string | undefined;
  readonly addressUrl?: string | undefined;
  readonly whatsappDigits?: string | undefined;
  readonly siteUrl?: string | undefined;
  readonly routeUrl?: string | undefined;
  readonly socials: readonly EmailLink[];
};
export type ReservationListItem = { readonly code: string; readonly guestName: string; readonly packageName: string | null; readonly guests: number; readonly details?: string | undefined };

export function safeBrandColor(color: string | undefined): string {
  return color && HEX_COLOR.test(color) ? color : DEFAULT_BRAND_COLOR;
}

export function mailKindOf(templateKey: string): MailKind {
  if (templateKey.startsWith('mail.staff.')) return 'staff';
  if (templateKey.startsWith('mail.account.')) return 'account';
  return 'guest';
}

const SOCIAL_LABELS: readonly (readonly [keyof SiteSettings['socialLinks'], string])[] = [
  ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['x', 'X'], ['linkedin', 'LinkedIn'],
];

export type MailAddress = {
  readonly street: string; readonly streetNumber: string; readonly complement: string; readonly district: string;
  readonly city: string; readonly state: string; readonly postalCode: string;
};

const POSTAL_CODE_SPLIT = 5;
const GOOGLE_MAPS_SEARCH_URL = 'https://www.google.com/maps/search/?api=1&query=';

// "Rua X, 12 - Apto 3, Centro, Cidade/UF, CEP 12345-678": only the parts that are filled.
export function formatMailAddress(address: MailAddress): string {
  const digits = address.postalCode.replace(/\D/g, '');
  const postalCode = digits.length === 8 ? `${digits.slice(0, POSTAL_CODE_SPLIT)}-${digits.slice(POSTAL_CODE_SPLIT)}` : digits;
  const street = [address.street.trim(), address.streetNumber.trim()].filter(Boolean).join(', ');
  const streetWithComplement = [street, address.complement.trim()].filter(Boolean).join(' - ');
  const city = [address.city.trim(), address.state.trim()].filter(Boolean).join('/');
  return [streetWithComplement, address.district.trim(), city, postalCode ? `CEP ${postalCode}` : ''].filter(Boolean).join(', ');
}

// "Como chegar" opens the company's own place on Google Maps (the link the owner pasted: name, photos and the route button), not a bare pin of coordinates;
// only without that link the route built from the coordinates is used.
export function placeUrlOf(location: SiteSettings['location']): string | undefined {
  return safeHttpUrl(location?.mapsUrl) ?? safeHttpUrl(location?.routeUrl);
}

// What the footer shows about the company: only what the owner filled in at Painel > Empresa/Site, nothing invented.
export function buildMailContact(params: { readonly siteSettings: SiteSettings; readonly siteUrl: string | undefined; readonly address?: MailAddress | undefined }): MailContact {
  const { siteSettings } = params;
  const place = [siteSettings.cityLabel, siteSettings.regionLabel].filter((part): part is string => Boolean(part?.trim())).join(' · ');
  const socials = SOCIAL_LABELS.flatMap(([network, label]) => {
    const url = siteSettings.socialLinks[network];
    return typeof url === 'string' && url ? [{ label, url }] : [];
  });
  const addressText = params.address ? formatMailAddress(params.address) : '';
  const routeUrl = placeUrlOf(siteSettings.location);
  return {
    locationText: place || undefined, addressText: addressText || undefined,
    addressUrl: addressText ? (safeHttpUrl(routeUrl) ?? `${GOOGLE_MAPS_SEARCH_URL}${encodeURIComponent(addressText)}`) : undefined, whatsappDigits: siteSettings.socialLinks.whatsapp || undefined,
    siteUrl: params.siteUrl, routeUrl, socials,
  };
}

function formatWhatsapp(digits: string): string {
  const local = digits.slice(WHATSAPP_PREFIX_LENGTH + WHATSAPP_AREA_CODE_LENGTH);
  const split = local.length - 4;
  return `+${digits.slice(0, WHATSAPP_PREFIX_LENGTH)} (${digits.slice(WHATSAPP_PREFIX_LENGTH, WHATSAPP_PREFIX_LENGTH + WHATSAPP_AREA_CODE_LENGTH)}) ${local.slice(0, split)}-${local.slice(split)}`;
}

// System-built HTML (rule: variables that need HTML are assembled here, escaped, never typed by whoever edits the model).
export type LogoSize = { readonly width: number; readonly height: number };

// The drawing centered on the company colour, at its own proportion (width and height from the image, never a forced square), with the name under it.
export function buildHeaderHtml(params: { readonly tenantName: string; readonly brandColor: string; readonly logo: EmailLogo; readonly logoSize?: LogoSize | undefined }): string {
  const textColor = readableTextOn(params.brandColor);
  const name = `<strong>${escapeEmailHtml(params.tenantName)}</strong>`;
  if (params.logo.kind === 'cid' && params.logoSize) {
    const { width, height } = params.logoSize;
    const image = `<img src="cid:${escapeEmailHtml(params.logo.contentId)}" alt="${escapeEmailHtml(params.tenantName)}" width="${width}" height="${height}" style="display:block;margin:0 auto;border:0;outline:none;width:${width}px;height:auto;max-width:100%">`;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${params.brandColor}" style="background:${params.brandColor};border-radius:11px 11px 0 0"><tr><td align="center" class="px" style="padding:22px 36px 18px;text-align:center">${image}<p style="margin:10px 0 0;${EMAIL_FONT};font-size:19px;line-height:25px;color:${textColor}">${name}</p></td></tr></table>`;
  }
  const logo = renderEmailLogoHtml({ displayName: params.tenantName, logo: params.logo });
  // Initials and name centered on one line (a nested centered table: Outlook ignores margin auto).
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${params.brandColor}" style="background:${params.brandColor};border-radius:11px 11px 0 0"><tr><td align="center" class="px" style="padding:20px 36px"><table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding-right:14px">${logo}</td><td valign="middle" style="${EMAIL_FONT};font-size:20px;line-height:26px;color:${textColor}">${name}</td></tr></table></td></tr></table>`;
}

export type MailButtonsParams = { readonly buttons: readonly MailButton[]; readonly brandColor: string; readonly showRawLink?: boolean | undefined; readonly locale?: SiteLocale | undefined };

// First button is the main action (solid, full width on phones); the others are plain text links under it.
export function buildButtonsHtml(params: MailButtonsParams): string {
  const [primary, ...others] = params.buttons;
  if (!primary) return '';
  const button = renderEmailButton({ label: primary.label, url: primary.url, color: params.brandColor });
  const raw = params.showRawLink ? renderEmailRawLink({ url: primary.url, caption: mailTextsOf(params.locale).footer.rawLinkCaption }) : '';
  const links = renderEmailTextLinks({ links: others, color: params.brandColor });
  // Centered as a block (a full-width table with a centered cell: Outlook ignores margin auto on its own).
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="text-align:center">${button}${links}${raw}</td></tr></table>`;
}

function externalLink(params: { readonly url: string; readonly label: string }): string {
  return `<a href="${escapeEmailHtml(params.url)}" target="_blank" style="color:#2b3a33;text-decoration:underline">${escapeEmailHtml(params.label)}</a>`;
}

function buildContactLines(params: { readonly contact: MailContact; readonly brandColor: string; readonly texts: MailTexts }): string {
  const { contact, brandColor, texts } = params;
  const parts: string[] = [];
  if (contact.addressText && contact.addressUrl) parts.push(`📍 ${externalLink({ url: contact.addressUrl, label: contact.addressText })}`);
  else if (contact.locationText && safeHttpUrl(contact.routeUrl)) parts.push(`📍 ${externalLink({ url: safeHttpUrl(contact.routeUrl) ?? '', label: contact.locationText })}`);
  else if (contact.locationText) parts.push(`📍 ${escapeEmailHtml(contact.locationText)}`);
  if (contact.whatsappDigits) parts.push(`💬 ${externalLink({ url: `https://wa.me/${contact.whatsappDigits}`, label: `WhatsApp ${formatWhatsapp(contact.whatsappDigits)}` })}`);
  const site = safeHttpUrl(contact.siteUrl);
  if (site) parts.push(`🌐 ${externalLink({ url: site, label: site.replace(/^https?:\/\//, '').replace(/\/$/, '') })}`);
  const route = safeHttpUrl(contact.routeUrl);
  if (route) parts.push(`🧭 ${externalLink({ url: route, label: texts.footer.route })}`);
  const rows = parts.map((part) => `<p style="margin:0 0 6px;${EMAIL_FONT};font-size:14px;line-height:21px;color:#2b3a33">${part}</p>`).join('');
  const socials = renderEmailTextLinks({ links: contact.socials, color: brandColor });
  return `${rows}${socials ? `<div style="margin-top:10px">${socials}</div>` : ''}`;
}

// The platform mark is a fixed public asset of the product (ada-branding rule), served next to the company site.
const ADA_MARK_PATH = 'icons/ada-technology.png';

function adaMarkUrl(siteUrl: string | undefined): string | undefined {
  const base = safeHttpUrl(siteUrl);
  return base ? `${base.replace(/\/?$/, '/')}${ADA_MARK_PATH}` : undefined;
}

export function buildFooterHtml(params: { readonly tenantName: string; readonly kind: MailKind; readonly brandColor: string; readonly contact?: MailContact | undefined; readonly note?: string | undefined; readonly year?: number | undefined; readonly locale?: SiteLocale | undefined }): string {
  const texts = mailTextsOf(params.locale);
  const year = params.year ?? new Date().getFullYear();
  const contact = params.kind === 'staff' || !params.contact ? '' : buildContactLines({ contact: params.contact, brandColor: params.brandColor, texts });
  const name = params.kind === 'staff' ? '' : `<p style="margin:0 0 12px;${EMAIL_FONT};font-size:15px;line-height:22px;color:#16231d"><strong>${escapeEmailHtml(params.tenantName)}</strong></p>`;
  const note = params.note ? `<p style="margin:0 0 8px;${EMAIL_FONT};font-size:13px;line-height:19px;color:#4d5a53">${escapeEmailHtml(params.note)}</p>` : '';
  const legal = `<p style="margin:${contact ? '16px' : '0'} 0 6px;${EMAIL_FONT};font-size:13px;line-height:19px;color:#4d5a53">${escapeEmailHtml(texts.footer[params.kind])}<br>© ${year} ${escapeEmailHtml(params.tenantName)}. ${escapeEmailHtml(texts.footer.rights)}</p>`;
  const markUrl = adaMarkUrl(params.contact?.siteUrl);
  const mark = markUrl ? `<img src="${escapeEmailHtml(markUrl)}" width="18" height="16" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:6px">` : '';
  const platform = `<p style="margin:0;${EMAIL_FONT};font-size:13px;line-height:19px;color:#4d5a53">${mark}${escapeEmailHtml(texts.footer.platformPrefix)}<a href="${ADA_URL}" target="_blank" rel="noreferrer" style="color:#4d5a53;text-decoration:underline">Ada Technology</a>${escapeEmailHtml(texts.footer.platformSuffix)}</p>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3f5f1" style="background:#f3f5f1;border-top:1px solid #dfe3dc;border-radius:0 0 11px 11px"><tr><td align="center" class="px" style="text-align:center;padding:${params.kind === 'staff' ? '20px 36px' : '28px 36px'}">${name}${contact}${note}${legal}${platform}</td></tr></table>`;
}

type PillSpec = EmailPill | undefined;

function pillFor(params: { readonly templateKey: string; readonly values: Readonly<Record<string, string>>; readonly texts: MailTexts }): PillSpec {
  const { templateKey, texts } = params;
  const label = params.values['statusLabel'];
  switch (templateKey) {
    case MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED:
    case MAIL_TEMPLATE_KEY.GUEST_ORDER_RECEIVED:
    case MAIL_TEMPLATE_KEY.STAFF_NEW_PREBOOKING:
    case MAIL_TEMPLATE_KEY.STAFF_NEW_VISIT:
      return { label: label ?? texts.pills.waiting, tone: 'warning' };
    case MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED:
    case MAIL_TEMPLATE_KEY.GUEST_REMINDER:
      return { label: label ?? texts.pills.confirmed, tone: 'success' };
    case MAIL_TEMPLATE_KEY.GUEST_PAYMENT_CONFIRMING:
      return { label: label ?? texts.pills.confirming, tone: 'info' };
    case MAIL_TEMPLATE_KEY.GUEST_PAYMENT_RECEIVED:
      return { label: label ?? texts.pills.paymentReceived, tone: 'success' };
    case MAIL_TEMPLATE_KEY.GUEST_RESERVATION_RESCHEDULED:
    case MAIL_TEMPLATE_KEY.STAFF_GUEST_RESCHEDULED:
      return { label: label ?? texts.pills.changed, tone: 'info' };
    case MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED:
      return { label: label ?? texts.pills.cancelled, tone: 'danger' };
    case MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED:
      return { label: label ?? texts.pills.expired, tone: 'danger' };
    case MAIL_TEMPLATE_KEY.GUEST_PAYMENT_REFUNDED:
      return { label: label ?? texts.pills.refunded, tone: 'warning' };
    case MAIL_TEMPLATE_KEY.GUEST_BALANCE_DUE:
    case MAIL_TEMPLATE_KEY.GUEST_PAYMENT_PENDING:
      return { label: label ?? texts.pills.balanceDue, tone: 'warning' };
    default:
      return undefined;
  }
}

function buildSummaryRows(params: { readonly kind: MailKind; readonly values: Readonly<Record<string, string>>; readonly locale: SiteLocale | undefined }): EmailSummaryRow[] {
  const { values } = params;
  const { summary } = mailTextsOf(params.locale);
  const rows: EmailSummaryRow[] = [];
  if (values['visitCode']) rows.push({ icon: '🧾', label: summary.visit, value: values['visitCode'], isCode: true });
  if (values['visitCode'] && values['eventDate']) rows.push({ icon: '📅', label: summary.eventOn, value: values['eventDate'] });
  if (values['visitCode'] && values['occasionText']) rows.push({ icon: '🎉', label: summary.occasion, value: values['occasionText'] });
  if (values['visitCode'] && values['visitWish']) rows.push({ icon: '🏡', label: summary.visit, value: values['visitWish'] });
  if (values['reservationCode']) rows.push({ icon: '🧾', label: summary.reservation, value: values['reservationCode'], isCode: true });
  if (values['orderCode']) rows.push({ icon: '🧾', label: summary.order, value: values['orderCode'], isCode: true });
  if (values['orderDates']) rows.push({ icon: '📅', label: summary.when, value: values['orderDates'] });
  if (params.kind === 'staff' && values['guestName']) rows.push({ icon: '👤', label: summary.guest, value: values['guestName'] });
  if (values['packageName']) rows.push({ icon: '🏡', label: summary.package, value: values['packageName'], detail: values['priceFromText'] });
  if (values['previousDates']) rows.push({ icon: '📅', label: summary.before, value: values['previousDates'], isStruck: true });
  if (values['reservationDates']) rows.push({ icon: values['previousDates'] ? '🔁' : '📅', label: values['previousDates'] ? summary.now : summary.dates, value: values['reservationDates'] });
  if (params.kind === 'staff' && values['guestPhone']) rows.push({ icon: '📞', label: summary.phone, value: values['guestPhone'] });
  if (params.kind === 'staff' && values['guestEmail']) rows.push({ icon: '✉️', label: summary.email, value: values['guestEmail'] });
  if (params.kind === 'staff' && values['partyText']) rows.push({ icon: '👥', label: summary.people, value: values['partyText'] });
  else if (values['guestsCount']) rows.push({ icon: '👥', label: summary.people, value: describePeople({ count: values['guestsCount'], locale: params.locale }) });
  rows.push(...buildPaymentRows({ values, summary }));
  if (values['orderItemsText']) rows.push({ icon: '🍽️', label: summary.dishes, value: values['orderItemsText'] });
  if (values['orderTotalText']) rows.push({ icon: '💰', label: summary.total, value: values['orderTotalText'] });
  if (params.kind === 'staff' && values['addons']) rows.push({ icon: '🎉', label: summary.addons, value: values['addons'] });
  if (params.kind === 'staff' && values['holdTotalText']) rows.push({ icon: '💰', label: 'Valor total', value: values['holdTotalText'] });
  if (params.kind === 'staff' && values['paymentMethodText']) rows.push({ icon: '💳', label: 'Forma de pagamento', value: values['paymentMethodText'], detail: values['payUntilText'] ? summary.payUntil.replace('{date}', values['payUntilText']) : undefined });
  if (params.kind === 'staff' && values['estimateText']) rows.push({ icon: '💰', label: summary.estimate, value: values['estimateText'] });
  if (params.kind === 'staff' && values['channelLabel']) rows.push({ icon: '📲', label: summary.channel, value: values['channelLabel'] });
  if (params.kind === 'staff' && values['guestNotes']) rows.push({ icon: '📝', label: summary.notes, value: values['guestNotes'] });
  return rows;
}

// The money of a reservation, when the e-mail is about it: what was paid, what to pay now (and until when), and the balance left with its due date.
function buildPaymentRows(params: { readonly values: Readonly<Record<string, string>>; readonly summary: MailTexts['summary'] }): EmailSummaryRow[] {
  const { values, summary } = params;
  const rows: EmailSummaryRow[] = [];
  if (values['paidAmount']) rows.push({ icon: '✅', label: summary.paid, value: values['paidAmount'], detail: values['paidInstallments'] ? summary.installments.replace('{count}', values['paidInstallments']) : undefined });
  if (values['amountDueNow']) rows.push({ icon: '💳', label: summary.dueNow, value: values['amountDueNow'], detail: values['payUntilText'] ? summary.payUntil.replace('{date}', values['payUntilText']) : undefined });
  if (values['balanceAmount']) rows.push({ icon: '⏳', label: summary.balance, value: values['balanceAmount'], detail: values['balanceDueDate'] ? summary.balanceDueOn.replace('{date}', values['balanceDueDate']) : undefined });
  else if (values['paidAmount']) rows.push({ icon: '⏳', label: summary.balance, value: summary.paidInFull });
  return rows;
}

export function buildSummaryCardHtml(params: { readonly templateKey: string; readonly values: Readonly<Record<string, string>>; readonly brandColor: string; readonly locale?: SiteLocale | undefined }): string {
  const kind = mailKindOf(params.templateKey);
  const texts = mailTextsOf(params.locale);
  const rows = buildSummaryRows({ kind, values: params.values, locale: params.locale });
  if (rows.length === 0) return '';
  return renderEmailSummaryCard({
    title: kind === 'staff' ? texts.summary.staffTitle : params.values['orderCode'] ? texts.summary.orderTitle : texts.summary.title, rows, accentColor: params.brandColor, pill: pillFor({ templateKey: params.templateKey, values: params.values, texts }), compact: kind === 'staff',
  });
}

// Daily-summary list: code, guest, package, people (and the crib / welcome surprise when there is one), as a zebra table.
export function buildReservationListHtml(items: readonly ReservationListItem[]): string {
  const hasDetails = items.some((item) => item.details);
  return renderEmailTable({
    columns: hasDetails ? ['Código', 'Hóspede', 'Pacote', 'Pessoas', 'Detalhes'] : ['Código', 'Hóspede', 'Pacote', 'Pessoas'],
    rows: items.map((item) => [item.code, item.guestName, item.packageName ?? 'Reserva', String(item.guests), ...(hasDetails ? [item.details ?? ''] : [])]),
    emptyText: 'Nenhuma.',
  });
}

export type SystemHtmlParams = {
  readonly templateKey: string;
  readonly tenantName: string;
  readonly brandColor: string;
  readonly logo: EmailLogo;
  readonly logoSize?: LogoSize | undefined;
  readonly buttons: readonly MailButton[];
  readonly buttonHtml?: string | undefined;
  readonly values: Readonly<Record<string, string>>;
  readonly contact?: MailContact | undefined;
  readonly year?: number | undefined;
  readonly locale?: SiteLocale | undefined;
};

export type SystemHtmlVariables = { readonly logoHtml: string; readonly buttonHtml: string; readonly footerHtml: string; readonly summaryCardHtml: string; readonly mealsOfferHtml: string };

const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/g;

// The meals line (text edited in Robô → Textos) as a boxed paragraph; empty when the company has no menu. Links are made clickable after escaping.
export function buildMealsOfferHtml(params: { readonly text: string | undefined; readonly brandColor: string }): string {
  const text = params.text?.trim() ?? '';
  if (text === '') return '';
  const linked = escapeEmailHtml(text).replace(URL_IN_TEXT, (url) => `<a href="${url}" style="color:${params.brandColor};font-weight:bold">${url}</a>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f7f4" style="background:#f6f7f4;border-left:4px solid ${params.brandColor};border-radius:8px"><tr><td style="padding:14px 18px;${EMAIL_FONT};font-size:14px;line-height:21px;color:#2b3a33">🍽️ ${linked}</td></tr></table>`;
}

// The HTML variables the system builds for every e-mail; sending and the editor preview both come through here, so they cannot drift apart.
export function buildSystemHtmlVariables(params: SystemHtmlParams): SystemHtmlVariables {
  const kind = mailKindOf(params.templateKey);
  return {
    logoHtml: buildHeaderHtml({ tenantName: params.tenantName, brandColor: params.brandColor, logo: params.logo, logoSize: params.logoSize }),
    buttonHtml: params.buttonHtml ?? buildButtonsHtml({ buttons: params.buttons.map((button) => ({ ...button, label: localizeButtonLabel({ label: button.label, locale: params.locale }) })), brandColor: params.brandColor, showRawLink: kind === 'account', locale: params.locale }),
    footerHtml: buildFooterHtml({ tenantName: params.tenantName, kind, brandColor: params.brandColor, contact: params.contact, year: params.year, locale: params.locale }),
    summaryCardHtml: buildSummaryCardHtml({ templateKey: params.templateKey, values: params.values, brandColor: params.brandColor, locale: params.locale }),
    mealsOfferHtml: buildMealsOfferHtml({ text: params.values['mealsOfferText'], brandColor: params.brandColor }),
  };
}
