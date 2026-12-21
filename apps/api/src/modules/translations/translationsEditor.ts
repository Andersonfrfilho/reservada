// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AddonsService } from '@/modules/catalog/addons.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import type { StayRulesService } from '@/modules/stayRules/stayRules.service';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { TRANSLATED_SITE_LOCALES, type TranslatedSiteLocale } from '@/shared/i18n/siteLocales';
import { listTranslatableFields, type TranslatableEntityType, type TranslatableFieldKind } from '@/shared/i18n/translatableFields';

import type { StoredTranslation } from './translations.service';

export type EditorField = {
  readonly path: string; readonly label: string; readonly kind: TranslatableFieldKind; readonly source: string | readonly string[];
  readonly translations: Partial<Record<TranslatedSiteLocale, string | readonly string[]>>;
};

export type EditorEntity = {
  readonly entityType: TranslatableEntityType; readonly entityKey: string; readonly title: string;
  readonly fields: readonly EditorField[];
  // Languages with every field filled, Portuguese included (the panel shows "3 de 4 idiomas").
  readonly completeLocaleCount: number;
};

export type EditorSources = {
  readonly packagesService: Pick<PackagesService, 'list'>;
  readonly menuItemsService: Pick<MenuItemsService, 'list'>;
  readonly addonsService: Pick<AddonsService, 'list'>;
  readonly botSettings: Pick<BotSettingsService, 'listFaq'>;
  readonly stayRules: Pick<StayRulesService, 'calendar'>;
};

type SourceEntity = { readonly entityType: TranslatableEntityType; readonly entityKey: string; readonly title: string; readonly source: unknown };

async function collectSources(params: { readonly tenant: Tenant; readonly sources: EditorSources }): Promise<SourceEntity[]> {
  const { tenant, sources } = params;
  const tenantId = tenant.id;
  const [packages, menuItems, addons, faq, calendar] = await Promise.all([
    sources.packagesService.list({ tenantId }), sources.menuItemsService.list({ tenantId }), sources.addonsService.list({ tenantId }),
    sources.botSettings.listFaq({ tenantId }), sources.stayRules.calendar(tenantId),
  ]);
  const sectionNames = [...new Set(menuItems.map((item) => item.category))];
  return [
    { entityType: 'site', entityKey: 'site', title: 'Textos do site', source: tenant.siteSettings },
    ...packages.map((item): SourceEntity => ({ entityType: 'package', entityKey: item.id, title: item.name, source: item })),
    ...sectionNames.map((name): SourceEntity => ({ entityType: 'menu_section', entityKey: name, title: name, source: { name } })),
    ...menuItems.map((item): SourceEntity => ({ entityType: 'menu_item', entityKey: item.id, title: item.name, source: item })),
    ...addons.map((item): SourceEntity => ({ entityType: 'addon', entityKey: item.id, title: item.name, source: item })),
    ...faq.map((item): SourceEntity => ({ entityType: 'faq', entityKey: item.id, title: item.question, source: item })),
    ...(tenant.siteSettings.segments ?? []).map((item): SourceEntity => ({ entityType: 'segment', entityKey: item.id, title: item.title, source: item })),
    ...calendar.seasons.map((item): SourceEntity => ({ entityType: 'season', entityKey: item.id, title: item.name, source: item })),
  ];
}

function isFilled(value: string | readonly string[] | undefined): boolean {
  if (value === undefined) return false;
  return typeof value === 'string' ? value.trim() !== '' : value.length > 0;
}

function toEditorEntity(entity: SourceEntity, stored: readonly StoredTranslation[]): EditorEntity | undefined {
  const mine = stored.filter((row) => row.entityType === entity.entityType && row.entityKey === entity.entityKey);
  const fields = listTranslatableFields({ entityType: entity.entityType, source: entity.source }).map((field): EditorField => ({
    path: field.path, label: field.label, kind: field.kind, source: field.source,
    translations: Object.fromEntries(mine.flatMap((row) => (row.fields[field.path] === undefined ? [] : [[row.locale, row.fields[field.path]]]))),
  }));
  if (fields.length === 0) return undefined;
  const complete = TRANSLATED_SITE_LOCALES.filter((locale) => fields.every((field) => isFilled(field.translations[locale]))).length;
  return { entityType: entity.entityType, entityKey: entity.entityKey, title: entity.title, fields, completeLocaleCount: complete + 1 };
}

// Every company text the site shows, with its Portuguese source and what each language already has.
export async function buildTranslationsEditor(params: { readonly tenant: Tenant; readonly sources: EditorSources; readonly stored: readonly StoredTranslation[] }): Promise<EditorEntity[]> {
  const entities = await collectSources(params);
  return entities.flatMap((entity) => toEditorEntity(entity, params.stored) ?? []);
}

export async function findEditorEntity(params: { readonly tenant: Tenant; readonly sources: EditorSources; readonly stored: readonly StoredTranslation[]; readonly entityType: TranslatableEntityType; readonly entityKey: string }): Promise<EditorEntity | undefined> {
  const entities = await buildTranslationsEditor(params);
  return entities.find((entity) => entity.entityType === params.entityType && entity.entityKey === params.entityKey);
}
