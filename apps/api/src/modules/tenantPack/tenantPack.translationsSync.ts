// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TranslatedSiteLocale } from '@/shared/i18n/siteLocales';
import { sanitizeTranslatedFields, type TranslatableEntityType } from '@/shared/i18n/translatableFields';

import type { PackTranslations } from './tenantPack.translationsSchema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

const IMPORT_ACTOR_IP = 'tenant-import';

type Target = { readonly entityType: TranslatableEntityType; readonly entityKey: string | undefined; readonly translations: PackTranslations };
type NamedEntity = { readonly id: string; readonly name: string };

const SITE_ENTITY_KEY = 'site';

function sectionTranslations(menuItems: SyncContext['pack']['menuItems']): Map<string, PackTranslations> {
  const sections = new Map<string, Record<string, Record<string, string>>>();
  for (const item of menuItems) {
    for (const [locale, name] of Object.entries(item.categoryTranslations ?? {})) {
      const section = sections.get(item.category) ?? {};
      section[locale] = { name };
      sections.set(item.category, section);
    }
  }
  return sections as Map<string, PackTranslations>;
}

function byName<TEntity extends NamedEntity>(entities: readonly TEntity[], names: readonly string[]): string | undefined {
  return names.flatMap((name) => entities.find((entity) => entity.name === name)?.id ?? [])[0];
}

// Pack entities keep their natural keys; their ids exist only after the other steps ran (a dry run may not have them yet).
async function collectTargets(context: SyncContext): Promise<Target[]> {
  const { pack, services, tenantId } = context;
  const { tenant } = pack;
  const [packages, dishes, addons, faq, calendar] = tenantId ? await Promise.all([
    services.packagesService.list({ tenantId }), services.menuItemsService.list({ tenantId }), services.addonsService.list({ tenantId }),
    services.botSettings.listFaq({ tenantId }), services.stayRules.calendar(tenantId),
  ]) : [[], [], [], [], { seasons: [], daysOff: [], blockedDates: [] }];
  return [
    ...(tenant.siteTranslations ? [{ entityType: 'site' as const, entityKey: SITE_ENTITY_KEY, translations: tenant.siteTranslations }] : []),
    ...pack.packages.flatMap((item) => (item.translations ? [{ entityType: 'package' as const, entityKey: byName(packages, [item.name, ...item.formerNames]), translations: item.translations }] : [])),
    ...[...sectionTranslations(pack.menuItems)].map(([name, translations]) => ({ entityType: 'menu_section' as const, entityKey: name, translations })),
    ...pack.menuItems.flatMap((item) => (item.translations ? [{ entityType: 'menu_item' as const, entityKey: byName(dishes, [item.name]), translations: item.translations }] : [])),
    ...pack.addons.addons.flatMap((item) => (item.translations ? [{ entityType: 'addon' as const, entityKey: byName(addons, [item.name]), translations: item.translations }] : [])),
    ...pack.faq.flatMap((item) => (item.translations ? [{ entityType: 'faq' as const, entityKey: faq.find((entry) => entry.question === item.question)?.id, translations: item.translations }] : [])),
    ...tenant.seasons.flatMap((season) => (season.translations ? [{ entityType: 'season' as const, entityKey: calendar.seasons.find((entry) => entry.name === season.body.name)?.id, translations: season.translations }] : [])),
  ];
}

type StoredByKey = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

const storedKey = (params: { readonly entityType: string; readonly entityKey: string; readonly locale: string }): string => `${params.entityType}\u0000${params.entityKey}\u0000${params.locale}`;

function isSameFields(left: Readonly<Record<string, unknown>>, right: Readonly<Record<string, unknown>>): boolean {
  return JSON.stringify(Object.entries(left).sort(([first], [second]) => first.localeCompare(second))) === JSON.stringify(Object.entries(right).sort(([first], [second]) => first.localeCompare(second)));
}

function outcomeOf(params: { readonly stored: Readonly<Record<string, unknown>> | undefined; readonly desired: Readonly<Record<string, unknown>> }): 'created' | 'updated' | 'unchanged' | 'removed' {
  const isEmpty = Object.keys(params.desired).length === 0;
  if (params.stored === undefined) return isEmpty ? 'unchanged' : 'created';
  if (isEmpty) return 'removed';
  return isSameFields(params.stored, params.desired) ? 'unchanged' : 'updated';
}

// Each language block present in the pack replaces that language for the entity (fields it does not list go away); a block left out leaves
// the panel's edits alone. Runs last, when every entity the pack names exists.
export async function syncTranslations(context: SyncContext): Promise<void> {
  const { tenantId } = context;
  const targets = await collectTargets(context);
  if (targets.length === 0) return;
  const stored: StoredByKey = new Map((tenantId ? await context.services.translations.listAll(tenantId) : []).map((row) => [storedKey(row), row.fields]));
  await inSequence(targets, async (target) => {
    await inSequence(Object.entries(target.translations) as [TranslatedSiteLocale, Record<string, unknown>][], async ([locale, fields]) => {
      const desired = sanitizeTranslatedFields({ entityType: target.entityType, fields });
      const { entityKey } = target;
      const outcome = outcomeOf({ stored: entityKey ? stored.get(storedKey({ entityType: target.entityType, entityKey, locale })) : undefined, desired });
      tally(context, 'translations', outcome);
      if (outcome === 'unchanged' || context.isDryRun || !tenantId || !entityKey) return;
      await context.services.translations.save({ tenantId, entityType: target.entityType, entityKey, locale, fields: desired, ip: IMPORT_ACTOR_IP });
    });
  });
}
