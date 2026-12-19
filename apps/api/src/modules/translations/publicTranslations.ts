// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readRequestLocale } from '@/shared/i18n/requestLocale';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { PORTUGUESE_LOOKUP, type TranslationLookup, type TranslationsService } from './translations.service';

export type TranslationSource = Pick<TranslationsService, 'lookup'>;

type WithId = { readonly id: string };
type MenuSectionLike<TItem> = { readonly name: string; readonly items: readonly TItem[] };

// Public routes answer in the page's language (`?lang=`); without the service (tests) or in Portuguese nothing changes.
export async function lookupFor(params: { readonly translations: TranslationSource | undefined; readonly tenantId: string; readonly locale: SiteLocale }): Promise<TranslationLookup> {
  if (params.translations === undefined || params.locale === 'pt-BR') return PORTUGUESE_LOOKUP;
  return params.translations.lookup({ tenantId: params.tenantId, locale: params.locale });
}

export function lookupForRequest(params: { readonly translations: TranslationSource | undefined; readonly tenantId: string; readonly url: URL }): Promise<TranslationLookup> {
  return lookupFor({ translations: params.translations, tenantId: params.tenantId, locale: readRequestLocale(params.url) });
}

export function translateList<TItem extends WithId>(params: { readonly lookup: TranslationLookup; readonly entityType: 'package' | 'menu_item' | 'addon' | 'season' | 'segment'; readonly items: readonly TItem[] }): TItem[] {
  return params.items.map((item) => params.lookup.translate({ entityType: params.entityType, entityKey: item.id, entity: item }));
}

// A section is keyed by its Portuguese name (the catalog's category).
export function translateMenuSections<TItem extends WithId, TSection extends MenuSectionLike<TItem>>(params: { readonly lookup: TranslationLookup; readonly sections: readonly TSection[] }): TSection[] {
  const { lookup } = params;
  return params.sections.map((section) => ({
    ...lookup.translate({ entityType: 'menu_section', entityKey: section.name, entity: section }),
    items: translateList({ lookup, entityType: 'menu_item', items: section.items }),
  }));
}
