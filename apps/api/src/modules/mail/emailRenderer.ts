// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { findUnsafeEmailHtml, htmlToPlainText, interpolateEmailHtml, type RenderedTemplate, type RenderTemplateParams, type TemplateRendererPort } from '@adatechnology/notification-contracts';
import { createDefaultTemplateRenderer } from '@adatechnology/notification-module';

import { MAIL_CHANNEL, SYSTEM_HTML_VARIABLES } from './mail.constant';

const TAG_PATTERN = /<[a-z][\s\S]*>/i;
const DOCTYPE_PATTERN = /<!doctype[^>]*>/i;
const HIDDEN_PREHEADER_PATTERN = /<div style="display:none[^>]*>[\s\S]*?<\/div>/i;
const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

export class UnsafeEmailTemplateError extends Error {
  constructor(readonly rules: readonly string[]) {
    super('E-mail template is not usable and was not sent');
    this.name = 'UnsafeEmailTemplateError';
  }
}

function toStrings(payload: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, typeof value === 'string' || typeof value === 'number' ? String(value) : '']));
}

function plainSubject(subject: string | undefined, values: Record<string, string>): string {
  return (subject ?? '').replace(PLACEHOLDER_PATTERN, (_match, name: string) => values[name] ?? '').replace(/[\r\n]+/g, ' ').trim();
}

// Escapes only the values, never the model text; a model that fails the safety check is refused instead of being sent.
export function renderEmailHtml(params: RenderTemplateParams): RenderedTemplate {
  const unsafe = findUnsafeEmailHtml(params.body);
  if (unsafe.length > 0) throw new UnsafeEmailTemplateError(unsafe);
  const values = toStrings(params.payload);
  const html = interpolateEmailHtml({ template: params.body, values, systemHtml: values, systemHtmlNames: SYSTEM_HTML_VARIABLES });
  return { title: plainSubject(params.subject, values), body: htmlToPlainText(html.replace(DOCTYPE_PATTERN, '').replace(HIDDEN_PREHEADER_PATTERN, '')), html };
}

export function createEmailTemplateRenderer(): TemplateRendererPort {
  const fallback = createDefaultTemplateRenderer();
  return {
    render: (params) => params.channel === MAIL_CHANNEL && TAG_PATTERN.test(params.body) ? renderEmailHtml(params) : fallback.render(params),
  };
}
