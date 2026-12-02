// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TenantPack } from './tenantPack.reader';
import { findTranslationIssues, type PackTranslationIssue } from './tenantPack.translationsSchema';

type Candidates = { readonly [Key in 'tenant' | 'packages' | 'menuItems' | 'addons' | 'faq']: TenantPack[Key] | undefined };

// A menu section is the dishes' Portuguese `category`: the dishes that name its translation must agree.
function findSectionConflicts(menuItems: TenantPack['menuItems']): PackTranslationIssue[] {
  const seen = new Map<string, { readonly dish: string; readonly text: string }>();
  return menuItems.flatMap((item) => Object.entries(item.categoryTranslations ?? {}).flatMap(([locale, text]): PackTranslationIssue[] => {
    const key = `${item.category}\u0000${locale}`;
    const first = seen.get(key);
    if (first === undefined) {
      seen.set(key, { dish: item.name, text });
      return [];
    }
    return first.text === text ? [] : [{ file: 'menuItems.json', message: `${item.name}: categoryTranslations.${locale} "${text}" difere de "${first.text}" (${first.dish}) na mesma seção "${item.category}"` }];
  }));
}

// Translation paths, values and section agreement of the whole pack, each problem naming its file and item.
export function findPackTranslationIssues(pack: Candidates): PackTranslationIssue[] {
  const site = findTranslationIssues({ file: 'tenant.json', label: 'siteTranslations', entityType: 'site', translations: pack.tenant?.siteTranslations });
  const seasons = (pack.tenant?.seasons ?? []).flatMap((season) => findTranslationIssues({ file: 'tenant.json', label: `temporada "${season.body.name}"`, entityType: 'season', translations: season.translations }));
  const packages = (pack.packages ?? []).flatMap((item) => findTranslationIssues({ file: 'packages.json', label: item.name, entityType: 'package', translations: item.translations }));
  const dishes = (pack.menuItems ?? []).flatMap((item) => findTranslationIssues({ file: 'menuItems.json', label: item.name, entityType: 'menu_item', translations: item.translations }));
  const addons = (pack.addons?.addons ?? []).flatMap((item) => findTranslationIssues({ file: 'addons.json', label: item.name, entityType: 'addon', translations: item.translations }));
  const faq = (pack.faq ?? []).flatMap((item) => findTranslationIssues({ file: 'faq.json', label: item.question, entityType: 'faq', translations: item.translations }));
  return [...site, ...seasons, ...packages, ...dishes, ...addons, ...faq, ...findSectionConflicts(pack.menuItems ?? [])];
}
