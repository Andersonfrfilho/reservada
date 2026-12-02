// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { TenantPackInvalidError } from '@/modules/tenantPack/tenantPack.reader';
import { createTenantPackImporter, type TenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { TranslationsService } from '@/modules/translations/translations.service';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = 'pacote-traducoes';
const SEASON = { name: 'Alta temporada', kind: 'high', startsOn: '2027-01-01', endsOn: '2027-01-31', minimumNights: 2, notice: 'Reserve com antecedência.' };

let context: TestContext;
let importer: TenantPackImporter;
let directory: string;
let translations: TranslationsService;

type Parts = Record<string, unknown>;

const baseTenant = (overrides: Parts = {}) => ({
  format: 'tenant-pack/v1', slug: SLUG, name: 'Pousada das Traduções', timezone: 'America/Sao_Paulo',
  siteSettings: {
    tagline: 'Descanso', cityLabel: 'Vila Exemplo', regionLabel: 'Serra', socialLinks: { instagram: 'https://instagram.com/exemplo' },
    announcement: { isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '', startsOn: '', endsOn: '' },
  },
  siteTranslations: { en: { tagline: 'Rest' }, es: { tagline: 'Descanso' } },
  seasons: [{ ...SEASON, translations: { en: { notice: 'Book ahead.' } } }],
  ...overrides,
});
const basePackages = (translationsOfRoom: unknown = { en: { name: 'Blue Room', description: 'Quiet.' }, 'zh-CN': { name: '蓝房' } }) => [
  { category: 'lodging', name: 'Quarto Azul', priceCents: 30_000, description: 'Tranquilo.', position: 1, translations: translationsOfRoom },
];
const baseMenu = (dish: Parts = {}) => [
  { category: 'Bebidas', name: 'Suco', description: 'Natural', priceCents: 1_000, position: 1, categoryTranslations: { en: 'Drinks', zh: '饮料' }, translations: { en: { name: 'Juice' } }, ...dish },
  { category: 'Bebidas', name: 'Água', priceCents: 500, position: 2, categoryTranslations: { en: 'Drinks' } },
];
const baseAddons = { groups: [{ name: 'Extras', position: 1 }], addons: [{ group: 'Extras', name: 'Berço', description: 'Para bebês', translations: { en: { name: 'Crib' } } }] };
const baseFaq = [{ question: 'Aceita pet?', answer: 'Sim.', translations: { en: { question: 'Pets allowed?', answer: 'Yes.' } } }];

async function writePack(parts: { readonly tenant?: unknown; readonly packages?: unknown; readonly menu?: unknown } = {}): Promise<void> {
  await mkdir(directory, { recursive: true });
  const json = (name: string, value: unknown) => writeFile(join(directory, name), JSON.stringify(value));
  await Promise.all([
    json('tenant.json', parts.tenant ?? baseTenant()), json('packages.json', parts.packages ?? basePackages()), json('menuItems.json', parts.menu ?? baseMenu()),
    json('addons.json', baseAddons), json('faq.json', baseFaq),
  ]);
}

const issuesOf = async (parts: Parameters<typeof writePack>[0]): Promise<{ readonly file: string; readonly message: string }[]> => {
  await writePack(parts);
  const error = await importer.import({ directory, isDryRun: true }).catch((caught: unknown) => caught);
  if (!(error instanceof TenantPackInvalidError)) throw new Error('the pack should have been refused');
  return [...error.issues];
};

async function stored(): Promise<Record<string, Record<string, unknown>>> {
  const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
  const rows = await translations.listAll(tenantId);
  return Object.fromEntries(rows.map((row) => [`${row.entityType}/${row.locale}`, row.fields]));
}

beforeAll(async () => {
  context = await createTestContext();
  importer = await createTenantPackImporter({ database, environment });
  translations = new TranslationsService(database);
  directory = await mkdtemp(join(tmpdir(), 'tenant-pack-translations-'));
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await context.stop();
});

describe('tenant pack translations', () => {
  test('validation names the file and the item for every unknown path, wrong value and section conflict at once', async () => {
    const issues = await issuesOf({
      tenant: baseTenant({ siteTranslations: { en: { 'restaurant.hours': 'texto no lugar de lista', 'nao.existe': 'x' } } }),
      packages: basePackages({ en: { name: '', 'details.content.amenities.0.label': 'Pool', bogus: 'x' } }),
      menu: baseMenu({ translations: { en: { accompaniments: ['lista'] } } }).map((dish, index) => (index === 1 ? { ...dish, categoryTranslations: { en: 'Beverages' } } : dish)),
    });
    const messages = issues.map((issue) => `${issue.file} | ${issue.message}`);
    const has = (fragment: string) => messages.some((message) => message.includes(fragment));
    expect(has('tenant.json | siteTranslations: translations.en.restaurant.hours: esperado uma lista')).toBe(true);
    expect(has('siteTranslations: translations.en.nao.existe: caminho não traduzível')).toBe(true);
    expect(has('packages.json | Quarto Azul: translations.en.name: esperado um texto não vazio')).toBe(true);
    expect(has('packages.json | Quarto Azul: translations.en.bogus')).toBe(true);
    expect(messages.some((message) => message.includes('translations.en.details.content.amenities.0.label'))).toBe(false);
    expect(has('menuItems.json | Suco: translations.en.accompaniments: esperado um texto não vazio')).toBe(true);
    expect(has('menuItems.json | Água: categoryTranslations.en "Beverages" difere de "Drinks"')).toBe(true);
    expect(await new TenantsService(database).findBySlugOrUndefined(SLUG)).toBeUndefined();
  });

  test('an unknown language and "zh" together with "zh-CN" are refused in the file that has them', async () => {
    const issues = await issuesOf({
      tenant: baseTenant({ siteTranslations: { fr: { tagline: 'Repos' } } }),
      packages: basePackages({ zh: { name: 'a' }, 'zh-CN': { name: 'b' } }),
    });
    expect(issues).toContainEqual({ file: 'tenant.json', message: 'siteTranslations: Unrecognized key: "fr"' });
    expect(issues.some((issue) => issue.file === 'packages.json' && issue.message.includes('Use "zh" ou "zh-CN"'))).toBe(true);
  });

  test('a dry run reports what would be created and writes nothing', async () => {
    await writePack();
    const { report } = await importer.import({ directory, isDryRun: true });
    expect(report.translations.created).toBeGreaterThan(0);
    expect(await new TenantsService(database).findBySlugOrUndefined(SLUG)).toBeUndefined();
  });

  test('the import stores the translations by entity, and a second run leaves them unchanged', async () => {
    const first = await importer.import({ directory, isDryRun: false });
    // site en+es, package en+zh-CN, section en+zh-CN, dish en, addon en, faq en, season en
    expect(first.report.translations).toEqual({ created: 10, updated: 0, unchanged: 0, removed: 0 });
    const rows = await stored();
    expect(rows['site/en']).toEqual({ tagline: 'Rest' });
    expect(rows['package/zh-CN']).toEqual({ name: '蓝房' });
    expect(rows['menu_section/zh-CN']).toEqual({ name: '饮料' });
    expect(rows['menu_item/en']).toEqual({ name: 'Juice' });
    expect(rows['faq/en']).toEqual({ question: 'Pets allowed?', answer: 'Yes.' });
    expect(rows['season/en']).toEqual({ notice: 'Book ahead.' });
    const second = await importer.import({ directory, isDryRun: false });
    expect(second.report.translations).toEqual({ created: 0, updated: 0, unchanged: 10, removed: 0 });
  });

  test('a language block in the pack replaces that language, and a language left out keeps what the database has', async () => {
    await writePack({ packages: basePackages({ en: { name: 'Blue Room' } }) });
    const dryRun = await importer.import({ directory, isDryRun: true });
    expect(dryRun.report.translations.updated).toBe(1);
    expect((await stored())['package/en']).toEqual({ name: 'Blue Room', description: 'Quiet.' });

    const { report } = await importer.import({ directory, isDryRun: false });
    expect(report.translations).toMatchObject({ updated: 1, created: 0 });
    const rows = await stored();
    expect(rows['package/en']).toEqual({ name: 'Blue Room' });
    expect(rows['package/zh-CN']).toEqual({ name: '蓝房' });
  });

  test('an empty language block removes it and an absent one is left alone', async () => {
    await writePack({ packages: basePackages({ en: {} }) });
    const { report } = await importer.import({ directory, isDryRun: false });
    expect(report.translations.removed).toBe(1);
    const rows = await stored();
    expect(rows['package/en']).toBeUndefined();
    expect(rows['package/zh-CN']).toEqual({ name: '蓝房' });
    expect(rows['site/es']).toEqual({ tagline: 'Descanso' });
  });
});
