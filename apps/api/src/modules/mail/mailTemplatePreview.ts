// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { ValidationError } from '@/shared/errors/AppError';

import { LOGO_CONTENT_ID, MAIL_CHANNEL, MAIL_LOCALE } from './mail.constant';
import { buildSystemHtmlVariables, safeBrandColor } from './mailLayout';
import catalog from './mailTemplates.json';
import { UnsafeEmailTemplateError, createEmailTemplateRenderer } from './emailRenderer';
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const PREVIEW_MAX_DOCUMENTS = 200;
const STAFF_KEY_PREFIX = 'mail.staff.';
const STAFF_BUTTON_LABEL = 'Abrir no painel';
const GUEST_BUTTON_LABEL = 'Ver minha conta';

export type TemplatePreviewParams = {
  readonly key: string;
  readonly subject: string;
  readonly body: string;
  readonly tenant: { readonly name: string; readonly primaryColor: string | undefined };
  // A real package of the company, so the sample reads like its own booking.
  readonly packageName: string | undefined;
  // Short-lived signed link to the company logo; absent means the initials block, like the sent e-mail.
  readonly logoUrl: string | undefined;
  readonly buttonUrl: string;
};

function sampleValues(params: TemplatePreviewParams): Record<string, string> {
  const entry = catalog.find((candidate) => candidate.key === params.key);
  const examples = Object.fromEntries((entry?.variables ?? []).map((variable) => [variable.name, variable.example]));
  return { ...examples, tenantName: params.tenant.name, ...(params.packageName ? { packageName: params.packageName } : {}) };
}

// The same renderer that renders the sent e-mail, fed with the company's own name, package, brand colour and logo.
export async function renderTemplatePreview(params: TemplatePreviewParams): Promise<{ readonly html: string; readonly subject: string }> {
  const brandColor = safeBrandColor(params.tenant.primaryColor);
  const buttonLabel = params.key.startsWith(STAFF_KEY_PREFIX) ? STAFF_BUTTON_LABEL : GUEST_BUTTON_LABEL;
  const system = buildSystemHtmlVariables({
    tenantName: params.tenant.name, brandColor, logo: params.logoUrl ? { kind: 'cid', contentId: LOGO_CONTENT_ID } : { kind: 'initials' },
    buttons: [{ label: buttonLabel, url: params.buttonUrl }],
  });
  // The e-mail carries the logo as an inline part (cid:); the browser reads it from the short-lived signed link instead.
  const payload = { ...sampleValues(params), ...system, logoHtml: system.logoHtml.replaceAll(`cid:${LOGO_CONTENT_ID}`, params.logoUrl ?? '') };
  try {
    const rendered = await createEmailTemplateRenderer().render({ channel: MAIL_CHANNEL, locale: MAIL_LOCALE, body: params.body, subject: params.subject, payload });
    return { html: rendered.html ?? '', subject: rendered.title };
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
