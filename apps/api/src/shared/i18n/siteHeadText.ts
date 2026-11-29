// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMessage } from './formatMessage';
import type { SiteLocale } from './siteLocales';

// The few words the server writes into the site's <head> before any script runs.
const DEFAULT_DESCRIPTION: Readonly<Record<SiteLocale, string>> = {
  'pt-BR': 'Faça seu pedido de reserva em {name}.',
  en: 'Request your booking at {name}.',
  es: 'Haz tu solicitud de reserva en {name}.',
  'zh-CN': '在{name}提交预订申请。',
};

const PRODUCT_DESCRIPTION: Readonly<Record<SiteLocale, string>> = {
  'pt-BR': 'Faça seu pedido de reserva: hospedagem, eventos e restaurante.',
  en: 'Request your booking: stays, events and restaurant.',
  es: 'Haz tu solicitud de reserva: hospedaje, eventos y restaurante.',
  'zh-CN': '提交预订申请：住宿、活动与餐厅。',
};

export function describeSiteDefault(params: { readonly locale: SiteLocale; readonly siteName: string }): string {
  return formatMessage({ template: DEFAULT_DESCRIPTION[params.locale], locale: params.locale, params: { name: params.siteName } });
}

export function describeProductDefault(locale: SiteLocale): string {
  return PRODUCT_DESCRIPTION[locale];
}
