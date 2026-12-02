// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMessage, type MessageParams } from './formatMessage';
import type { SiteLocale } from './siteLocales';

// The words the server writes into each public page's <head> and prerendered body. `{place}` / `{names}` are only used when the company has that data.
type SeoMessages = {
  readonly lodging: string;
  readonly events: string;
  readonly restaurant: string;
  readonly homeTitle: string;
  readonly homeTitleInPlace: string;
  readonly homeDescription: string;
  readonly homeDescriptionInPlace: string;
  readonly productsTitle: string;
  readonly productsDescription: string;
  readonly productsDescriptionInPlace: string;
  readonly detailTitle: string;
  readonly detailDescription: string;
  readonly detailDescriptionInPlace: string;
  readonly aboutTitle: string;
  readonly aboutFallbackTitle: string;
  readonly newsTitle: string;
  readonly newsDescription: string;
  readonly fromPrice: string;
  readonly navProducts: string;
  readonly navAbout: string;
  readonly navNews: string;
  readonly navMenu: string;
};

const SEO_MESSAGES: Readonly<Record<SiteLocale, SeoMessages>> = {
  'pt-BR': {
    lodging: 'hospedagem', events: 'eventos', restaurant: 'restaurante',
    homeTitle: '{name} — {offers}', homeTitleInPlace: '{name} — {offers} em {place}',
    homeDescription: '{name}: {offers}. Faça seu pedido de reserva.', homeDescriptionInPlace: '{name}: {offers} em {place}. Faça seu pedido de reserva.',
    productsTitle: '{type} — {name}', productsDescription: '{type} de {name}: {names}.', productsDescriptionInPlace: '{type} de {name} em {place}: {names}.',
    detailTitle: '{offer} — {name}', detailDescription: '{offer} em {name}. Faça seu pedido de reserva.', detailDescriptionInPlace: '{offer} em {name}, {place}. Faça seu pedido de reserva.',
    aboutTitle: '{title} — {name}', aboutFallbackTitle: 'Nossa história — {name}', newsTitle: 'Novidades — {name}', newsDescription: 'Novidades de {name}.',
    fromPrice: 'a partir de {price}', navProducts: 'Ver todas as opções', navAbout: 'Nossa história', navNews: 'Novidades', navMenu: 'Cardápio',
  },
  en: {
    lodging: 'lodging', events: 'events', restaurant: 'restaurant',
    homeTitle: '{name} — {offers}', homeTitleInPlace: '{name} — {offers} in {place}',
    homeDescription: '{name}: {offers}. Request your booking.', homeDescriptionInPlace: '{name}: {offers} in {place}. Request your booking.',
    productsTitle: '{type} — {name}', productsDescription: '{type} at {name}: {names}.', productsDescriptionInPlace: '{type} at {name} in {place}: {names}.',
    detailTitle: '{offer} — {name}', detailDescription: '{offer} at {name}. Request your booking.', detailDescriptionInPlace: '{offer} at {name}, {place}. Request your booking.',
    aboutTitle: '{title} — {name}', aboutFallbackTitle: 'Our story — {name}', newsTitle: 'News — {name}', newsDescription: 'News from {name}.',
    fromPrice: 'from {price}', navProducts: 'See all options', navAbout: 'Our story', navNews: 'News', navMenu: 'Menu',
  },
  es: {
    lodging: 'hospedaje', events: 'eventos', restaurant: 'restaurante',
    homeTitle: '{name} — {offers}', homeTitleInPlace: '{name} — {offers} en {place}',
    homeDescription: '{name}: {offers}. Haz tu solicitud de reserva.', homeDescriptionInPlace: '{name}: {offers} en {place}. Haz tu solicitud de reserva.',
    productsTitle: '{type} — {name}', productsDescription: '{type} de {name}: {names}.', productsDescriptionInPlace: '{type} de {name} en {place}: {names}.',
    detailTitle: '{offer} — {name}', detailDescription: '{offer} en {name}. Haz tu solicitud de reserva.', detailDescriptionInPlace: '{offer} en {name}, {place}. Haz tu solicitud de reserva.',
    aboutTitle: '{title} — {name}', aboutFallbackTitle: 'Nuestra historia — {name}', newsTitle: 'Novedades — {name}', newsDescription: 'Novedades de {name}.',
    fromPrice: 'desde {price}', navProducts: 'Ver todas las opciones', navAbout: 'Nuestra historia', navNews: 'Novedades', navMenu: 'Carta',
  },
  'zh-CN': {
    lodging: '住宿', events: '活动', restaurant: '餐厅',
    homeTitle: '{name} — {offers}', homeTitleInPlace: '{name} — {place}的{offers}',
    homeDescription: '{name}：{offers}。提交预订申请。', homeDescriptionInPlace: '{name}：{place}的{offers}。提交预订申请。',
    productsTitle: '{type} — {name}', productsDescription: '{name}的{type}：{names}。', productsDescriptionInPlace: '{name}（{place}）的{type}：{names}。',
    detailTitle: '{offer} — {name}', detailDescription: '{name}的{offer}。提交预订申请。', detailDescriptionInPlace: '{name}（{place}）的{offer}。提交预订申请。',
    aboutTitle: '{title} — {name}', aboutFallbackTitle: '我们的故事 — {name}', newsTitle: '最新动态 — {name}', newsDescription: '{name}的最新动态。',
    fromPrice: '{price}起', navProducts: '查看全部选项', navAbout: '我们的故事', navNews: '最新动态', navMenu: '菜单',
  },
};

export type SeoMessageKey = keyof SeoMessages;

export function seoText(params: { readonly locale: SiteLocale; readonly key: SeoMessageKey; readonly values?: MessageParams }): string {
  return formatMessage({ template: SEO_MESSAGES[params.locale][params.key], locale: params.locale, params: params.values ?? {} });
}

// "hospedagem, eventos e restaurante" in the page's language.
export function joinList(params: { readonly locale: SiteLocale; readonly items: readonly string[] }): string {
  return new Intl.ListFormat(params.locale, { style: 'long', type: 'conjunction' }).format(params.items);
}
