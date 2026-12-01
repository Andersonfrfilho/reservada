// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

// The prefilled chat text; with an attribution code it ends with "(cód. AB12CD)" so the server can tie the conversation to the ad click.
export function buildWhatsAppText(params: { readonly message?: string | undefined; readonly code?: string | undefined }): string | undefined {
  if (params.code === undefined) return params.message;
  return `${params.message ?? t('site.whatsapp.greeting')} ${t('site.whatsapp.codeSuffix', { code: params.code })}`;
}

export function appendWhatsAppText(url: string, text: string | undefined): string {
  return text === undefined ? url : `${url}${url.includes('?') ? '&' : '?'}text=${encodeURIComponent(text)}`;
}
