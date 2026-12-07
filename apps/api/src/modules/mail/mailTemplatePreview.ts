// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { ValidationError } from '@/shared/errors/AppError';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

import { LOGO_CONTENT_ID, MAIL_CHANNEL, MAIL_LOCALE, MAIL_TEMPLATE_KEY } from './mail.constant';
import { buildReservationListHtml, buildSystemHtmlVariables, mailKindOf, safeBrandColor, type MailButton, type MailContact, type ReservationListItem } from './mailLayout';
import { describeReservationDates } from './mail.service';
import catalog from './mailTemplates.json';
import { UnsafeEmailTemplateError, createEmailTemplateRenderer } from './emailRenderer';
import { markEmailForEnvironment } from './mailEnvironmentMark';
const SAMPLE_STAY = { checkIn: '2026-12-12', checkOut: '2026-12-14', reservedTime: null } as const;
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const PREVIEW_MAX_DOCUMENTS = 200;
const ACCOUNT_LABEL = 'Ver minha conta';
const SAMPLE_ARRIVALS: readonly ReservationListItem[] = [
  { code: 'RES-2031', guestName: 'Maria Souza', packageName: 'Chalé Jardim', guests: 3 },
  { code: 'RES-2034', guestName: 'João Lima', packageName: 'Casa do Lago', guests: 6 },
];
const SAMPLE_DEPARTURES: readonly ReservationListItem[] = [{ code: 'RES-2027', guestName: 'Paula Reis', packageName: 'Chalé Jardim', guests: 2 }];
const BUTTON_LABEL_BY_KEY: Readonly<Record<string, string>> = {
  [MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED]: 'Como chegar', [MAIL_TEMPLATE_KEY.GUEST_REMINDER]: 'Como chegar',
  [MAIL_TEMPLATE_KEY.GUEST_REVIEW_REQUEST]: 'Avaliar a estadia', [MAIL_TEMPLATE_KEY.STAFF_ACCESS_BLOCKED]: 'Ver atividade no painel', [MAIL_TEMPLATE_KEY.STAFF_GUEST_ON_CALL]: 'Abrir a conversa',
  [MAIL_TEMPLATE_KEY.STAFF_PASSWORD_RESET]: 'Criar uma nova senha', [MAIL_TEMPLATE_KEY.STAFF_EMAIL_CHANGE_CONFIRMATION]: 'Confirmar novo e-mail', [MAIL_TEMPLATE_KEY.STAFF_EMAIL_CHANGED]: 'Abrir o painel', [MAIL_TEMPLATE_KEY.GUEST_PASSWORD_RESET]: 'Criar uma nova senha',
  [MAIL_TEMPLATE_KEY.GUEST_EMAIL_CONFIRMATION]: 'Confirmar meu e-mail', [MAIL_TEMPLATE_KEY.GUEST_CAMPAIGN_COUPON]: 'Reservar com desconto',
  [MAIL_TEMPLATE_KEY.GUEST_COMMUNITY_POST_APPROVED]: 'Ver o post publicado', [MAIL_TEMPLATE_KEY.GUEST_COMMUNITY_POST_REJECTED]: 'Ver minhas histórias',
};

// The buttons the real send would carry for this model: the main action first, "Ver minha conta" as the secondary link of guest mails.
function previewButtons(params: { readonly key: string; readonly buttonUrl: string }): MailButton[] {
  const kind = mailKindOf(params.key);
  const primary = { label: BUTTON_LABEL_BY_KEY[params.key] ?? (kind === 'staff' ? 'Abrir no painel' : ACCOUNT_LABEL), url: params.buttonUrl };
  const isSecondaryAccount = kind === 'guest' && primary.label !== ACCOUNT_LABEL;
  return isSecondaryAccount ? [primary, { label: ACCOUNT_LABEL, url: params.buttonUrl }] : [primary];
}

export type TemplatePreviewParams = {
  readonly key: string;
  readonly subject: string;
  readonly body: string;
  readonly tenant: { readonly name: string; readonly primaryColor: string | undefined; readonly contact?: MailContact | undefined };
  // A real package of the company, so the sample reads like its own booking.
  readonly packageName: string | undefined;
  // Short-lived signed link to the company logo; absent means the initials block, like the sent e-mail.
  readonly logoUrl: string | undefined;
  readonly logoSize?: { readonly width: number; readonly height: number } | undefined;
  readonly buttonUrl: string;
  // The model's language: the system-built parts (card, footer, buttons) and the sample dates follow it.
  readonly locale?: SiteLocale | undefined;
  // Outside production: the preview carries the same prefix and banner the send does.
  readonly isEnvironmentMarked?: boolean;
};

function sampleValues(params: TemplatePreviewParams): Record<string, string> {
  const entry = catalog.find((candidate) => candidate.key === params.key);
  const examples = Object.fromEntries((entry?.variables ?? []).map((variable) => [variable.name, variable.example]));
  const isTranslated = params.locale !== undefined && params.locale !== DEFAULT_SITE_LOCALE;
  const dates = isTranslated ? { reservationDates: describeReservationDates(SAMPLE_STAY, params.locale), previousDates: describeReservationDates({ ...SAMPLE_STAY, checkIn: '2026-12-05', checkOut: '2026-12-07' }, params.locale) } : {};
  return { ...examples, ...dates, tenantName: params.tenant.name, ...(params.packageName ? { packageName: params.packageName } : {}) };
}

// The same renderer that renders the sent e-mail, fed with the company's own name, package, brand colour and logo.
export async function renderTemplatePreview(params: TemplatePreviewParams): Promise<{ readonly html: string; readonly subject: string }> {
  const brandColor = safeBrandColor(params.tenant.primaryColor);
  const values = sampleValues(params);
  const system = buildSystemHtmlVariables({
    templateKey: params.key, tenantName: params.tenant.name, brandColor, logo: params.logoUrl ? { kind: 'cid', contentId: LOGO_CONTENT_ID } : { kind: 'initials' }, logoSize: params.logoUrl ? params.logoSize : undefined,
    buttons: previewButtons({ key: params.key, buttonUrl: params.buttonUrl }), values, contact: params.tenant.contact, locale: params.locale,
  });
  // The e-mail carries the logo as an inline part (cid:); the browser reads it from the short-lived signed link instead.
  const dailyTables = params.key === MAIL_TEMPLATE_KEY.STAFF_DAILY_SUMMARY ? { arrivalsTableHtml: buildReservationListHtml(SAMPLE_ARRIVALS), departuresTableHtml: buildReservationListHtml(SAMPLE_DEPARTURES) } : {};
  const payload = { ...values, ...dailyTables, ...system, logoHtml: system.logoHtml.replaceAll(`cid:${LOGO_CONTENT_ID}`, params.logoUrl ?? '') };
  try {
    const rendered = await createEmailTemplateRenderer().render({ channel: MAIL_CHANNEL, locale: params.locale ?? MAIL_LOCALE, body: params.body, subject: params.subject, payload });
    const preview = { html: rendered.html ?? '', subject: rendered.title };
    if (!params.isEnvironmentMarked) return preview;
    const marked = markEmailForEnvironment({ ...preview, text: '' });
    return { html: marked.html, subject: marked.subject };
  } catch (error: unknown) {
    if (error instanceof UnsafeEmailTemplateError) throw new ValidationError('O modelo tem HTML que e-mail não aceita', { rules: error.rules });
    throw error;
  }
}

// Rendered previews live a few minutes in memory (one instance per company): the iframe loads them by a signed link, with its own content policy.
export class TemplatePreviewStore {
  private readonly documents = new Map<string, { readonly html: string; readonly expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  put(html: string): string {
    this.evictExpired();
    while (this.documents.size >= PREVIEW_MAX_DOCUMENTS) {
      const oldest = this.documents.keys().next().value;
      if (oldest === undefined) break;
      this.documents.delete(oldest);
    }
    const id = randomUUID();
    this.documents.set(id, { html, expiresAt: this.now() + PREVIEW_TTL_MS });
    return id;
  }

  find(id: string): string | undefined {
    const found = this.documents.get(id);
    if (!found) return undefined;
    if (found.expiresAt < this.now()) {
      this.documents.delete(id);
      return undefined;
    }
    return found.html;
  }

  private evictExpired(): void {
    const now = this.now();
    for (const [id, document] of this.documents) if (document.expiresAt < now) this.documents.delete(id);
  }
}

export const TEMPLATE_PREVIEW_TTL_SECONDS = PREVIEW_TTL_MS / 1000;
