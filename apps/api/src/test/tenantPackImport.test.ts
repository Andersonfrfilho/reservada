// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { count, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { createReservadaContentModule } from '@/modules/content/contentModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { TenantPackInvalidError } from '@/modules/tenantPack/tenantPack.reader';
import { createTenantPackImporter, type TenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { ENTITY_KINDS, type TenantPackReport } from '@/modules/tenantPack/tenantPack.types';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = 'pacote-teste';
const RED_PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const BLUE_PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/Z8rsEQAAAABJRU5ErkJggg==';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
const OWNER = { name: 'Dona', email: 'dona@pacote.local', password: 'senha-do-pacote-1' };

let context: TestContext;
let importer: TenantPackImporter;
let directory: string;

const tenant = (overrides: Record<string, unknown> = {}) => ({
  format: 'tenant-pack/v1', slug: SLUG, name: 'Pousada do Pacote', timezone: 'America/Sao_Paulo',
  businessHours: [{ weekday: 1, opensAt: '08:00', closesAt: '18:00' }],
  siteSettings: {
    tagline: 'Descanso', cityLabel: 'Vila Exemplo', regionLabel: 'Serra',
    socialLinks: { instagram: 'https://instagram.com/exemplo', whatsapp: '5500000000000' },
    announcement: { isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '{{PUBLIC_BASE_URL}}/', startsOn: '', endsOn: '' },
  },
  menuOptions: [{ title: 'Hospedagem', description: 'Quartos', action: 'lodging_packages', position: 1 }, { title: 'Falar com a equipe', action: 'human', position: 2 }],
  brand: { logo: 'brand/logo.svg' }, photos: { hero: ['photos/hero.png'], gallery: ['photos/g1.png'] },
  units: [{ name: 'Unidade Teste', address: 'Rua Exemplo, 1' }],
  ...overrides,
});
const packages = (price = 30_000) => [
  { category: 'lodging', name: 'Quarto Azul', priceCents: price, priceNote: 'por noite', includes: 'Café', capacity: '2 pessoas', notes: '', position: 1, photoFile: 'photos/room.png' },
  { category: 'event', name: 'Salão', priceCents: null, position: 2 },
];
const menuItems = () => [{ category: 'Pratos', name: 'Sopa de legumes', description: 'Da casa', priceCents: 5_000, position: 1 }];
const faq = (answer = 'Sim.') => [{ question: 'Aceita pet?', answer, keywords: ['Pet', 'cachorro', 'pet'], position: 1 }];
const quickReplies = () => [{ title: 'Oi', shortcut: 'oi', body: 'Olá!' }];

async function writePack(parts: { readonly tenantFile?: unknown; readonly packagesFile?: unknown; readonly faqFile?: unknown; readonly roomImage?: string } = {}): Promise<void> {
  await mkdir(join(directory, 'brand'), { recursive: true });
  await mkdir(join(directory, 'photos'), { recursive: true });
  const json = (name: string, value: unknown) => writeFile(join(directory, name), JSON.stringify(value));
  await Promise.all([
    json('tenant.json', parts.tenantFile ?? tenant()), json('packages.json', parts.packagesFile ?? packages()), json('faq.json', parts.faqFile ?? faq()),
    json('menuItems.json', menuItems()), json('quickReplies.json', quickReplies()),
    json('botTexts.json', { welcome: 'Bem-vindo à {{tenantName}}!' }),
    writeFile(join(directory, 'brand/logo.svg'), SVG),
    writeFile(join(directory, 'photos/hero.png'), Buffer.from(RED_PIXEL, 'base64')), writeFile(join(directory, 'photos/g1.png'), Buffer.from(RED_PIXEL, 'base64')),
    writeFile(join(directory, 'photos/room.png'), Buffer.from(parts.roomImage ?? RED_PIXEL, 'base64')),
  ]);
}

const totals = (report: TenantPackReport) => ENTITY_KINDS.reduce((sum, kind) => ({
  created: sum.created + report[kind].created, updated: sum.updated + report[kind].updated, unchanged: sum.unchanged + report[kind].unchanged,
  removed: sum.removed + report[kind].removed,
}), { created: 0, updated: 0, unchanged: 0, removed: 0 });

async function imageCount(tenantId: string): Promise<number> {
  const [row] = await database.select({ total: count() }).from(productImages).where(eq(productImages.tenantId, tenantId));
  return row?.total ?? 0;
}

beforeAll(async () => {
  context = await createTestContext();
  importer = await createTenantPackImporter({ database, environment });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await context.stop();
});

describe('T3.1 tenant-pack/v1 import', () => {
  test('a dry run reports what would be created and writes nothing', async () => {
    directory = await mkdtemp(join(tmpdir(), 'tenant-pack-'));
    await writePack();
    const { report } = await importer.import({ directory, isDryRun: true, owner: OWNER });
    expect(report.tenant).toEqual({ created: 1, updated: 0, unchanged: 0, removed: 0 });
    expect(report.packages.created).toBe(2);
    expect(report.owner.created).toBe(1);
    expect(await new TenantsService(database).findBySlugOrUndefined(SLUG)).toBeUndefined();
  });

  test('the import creates everything through the services, and a second run leaves it all unchanged', async () => {
    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report).toMatchObject({
      tenant: { created: 1 }, owner: { created: 1 }, brand: { created: 1 }, photos: { created: 2 }, menuOptions: { created: 2 },
      faq: { created: 1 }, packages: { created: 2 }, menuItems: { created: 1 }, quickReplies: { created: 1 }, botTexts: { updated: 1 }, newsPost: { created: 0 },
    });
    const created = await new TenantsService(database).findBySlug(SLUG);
    expect(created.siteSettings.announcement.buttonUrl).toBe(`${environment.PUBLIC_BASE_URL}/`);
    expect(created.siteSettings.brand?.logoId).toBeDefined();
    expect((await new BotSettingsService(database).listFaq({ tenantId: created.id }))[0]?.keywords).toEqual(['pet', 'cachorro']);
    const room = (await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId: created.id })).find((item) => item.name === 'Quarto Azul');
    expect(room?.photoUrl).toMatch(new RegExp(`^/v1/public/${SLUG}/media/`));
    const imagesAfterFirst = await imageCount(created.id);
    expect(imagesAfterFirst).toBe(4);

    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(totals(second.report)).toEqual({ created: 0, updated: 0, unchanged: totals(second.report).unchanged, removed: 0 });
    expect(second.report.packages.unchanged).toBe(2);
    expect(await imageCount(created.id)).toBe(imagesAfterFirst);
  });

  test('a changed pack updates by natural key without duplicating, and replaces only the photo whose bytes changed', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    await writePack({ packagesFile: packages(35_000), faqFile: faq('Sim, com aviso.'), roomImage: BLUE_PIXEL });
    const { report } = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(report.packages).toEqual({ created: 0, updated: 1, unchanged: 1, removed: 0 });
    expect(report.faq.updated).toBe(1);
    expect(report.brand.unchanged + report.photos.unchanged).toBe(3);
    const catalog = createReservadaCatalogModule(database);
    const list = await new PackagesService(catalog).list({ tenantId });
    expect(list.map((item) => item.name).sort()).toEqual(['Quarto Azul', 'Salão']);
    expect(list.find((item) => item.name === 'Quarto Azul')?.priceCents).toBe(35_000);
    expect((await new MenuItemsService(catalog).list({ tenantId }))).toHaveLength(1);
    expect(await imageCount(tenantId)).toBe(4);
  });

  test('the pack owns the package photos: a listed gallery is synced by bytes and a photo no longer listed is taken off', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const withGallery = (gallery: readonly string[], photoFile?: string) => [
      { ...packages(35_000)[0], ...(photoFile ? { photoFile } : { photoFile: undefined }), details: { content: { galleryFiles: gallery } } },
      packages()[1],
    ];
    await writePack({ packagesFile: withGallery(['photos/hero.png', 'photos/g1.png'], 'photos/room.png'), roomImage: BLUE_PIXEL });
    await importer.import({ directory, isDryRun: false, owner: OWNER });
    const service = new PackagesService(createReservadaCatalogModule(database));
    const roomOf = async () => (await service.list({ tenantId })).find((item) => item.name === 'Quarto Azul');
    expect((await roomOf())?.details.content.gallery).toHaveLength(2);
    const withPhotos = await imageCount(tenantId);

    await writePack({ packagesFile: withGallery(['photos/g1.png']), roomImage: BLUE_PIXEL });
    const dryRun = await importer.import({ directory, isDryRun: true, owner: OWNER });
    expect(dryRun.report.packagePhotos.removed).toBe(2);
    const { report } = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(report.packagePhotos.removed).toBe(2);
    const room = await roomOf();
    expect(room?.photoUrl).toBeNull();
    expect(room?.details.content.gallery).toHaveLength(1);
    expect(await imageCount(tenantId)).toBe(withPhotos - 2);

    const again = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(again.report.packagePhotos.removed).toBe(0);
    expect(again.report.packages.unchanged).toBe(2);
  });

  test('a package renamed with formerNames keeps its id instead of becoming a new package', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const service = new PackagesService(createReservadaCatalogModule(database));
    const before = (await service.list({ tenantId })).find((item) => item.name === 'Salão');
    await writePack({ packagesFile: [packages()[0], { ...packages()[1], name: 'Salão de festas', formerNames: ['Salão'] }] });
    const { report } = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(report.packages.created).toBe(0);
    const after = await service.list({ tenantId });
    expect(after.find((item) => item.name === 'Salão de festas')?.id).toBe(before?.id ?? 'missing');
    expect(after.some((item) => item.name === 'Salão')).toBe(false);
    await writePack();
    await importer.import({ directory, isDryRun: false, owner: OWNER });
  });

  test('photos.common fills the common photos and includesCommonPhotos reaches the package, idempotent on a second run', async () => {
    const tenantsService = new TenantsService(database);
    const tenantId = (await tenantsService.findBySlug(SLUG)).id;
    const service = new PackagesService(createReservadaCatalogModule(database));
    const withFlag = [{ ...packages()[0], details: { content: { includesCommonPhotos: true } } }, packages()[1]];
    await writePack({ tenantFile: tenant({ photos: { hero: ['photos/hero.png'], gallery: ['photos/g1.png'], common: ['photos/hero.png', 'photos/g1.png'] } }), packagesFile: withFlag });
    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report.photos.created).toBe(2);
    expect((await tenantsService.findBySlug(SLUG)).siteSettings.commonPhotoIds).toHaveLength(2);
    const room = async () => (await service.list({ tenantId })).find((item) => item.name === 'Quarto Azul');
    expect((await room())?.details.content.includesCommonPhotos).toBe(true);
    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(second.report.photos).toMatchObject({ created: 0, updated: 0 });
    expect(second.report.packages.unchanged).toBe(2);
    await writePack();
    await importer.import({ directory, isDryRun: false, owner: OWNER });
  });

  test('news.json posts import through the content module: status, cover, idempotent by slug, updates in place', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const content = createReservadaContentModule({ database, environment }).useCases;
    const post = (overrides: Record<string, unknown> = {}) => ({
      slug: 'primeiro-post', title: 'Primeiro post', excerpt: 'Resumo', body: 'Texto **forte**', tags: ['novidades'],
      coverFile: 'photos/hero.png', coverAlt: 'Capa', publishedAt: '2026-01-10T12:00:00-03:00', status: 'published', ...overrides,
    });
    await writeFile(join(directory, 'news.json'), JSON.stringify([post(), post({ slug: 'rascunho', title: 'Rascunho', status: 'draft', publishedAt: undefined })]));
    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report.newsPost).toEqual({ created: 2, updated: 0, unchanged: 0, removed: 0 });
    const listed = (await content.listPosts.execute({ companyId: tenantId })).data;
    expect(listed.find((item) => item.slug === 'primeiro-post')).toMatchObject({ status: 'published', tags: ['novidades'] });
    expect(listed.find((item) => item.slug === 'primeiro-post')?.coverImageUrl).toMatch(/^https?:\/\//);
    expect(listed.find((item) => item.slug === 'rascunho')?.status).toBe('draft');
    const imagesWithCovers = await imageCount(tenantId);

    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(second.report.newsPost).toEqual({ created: 0, updated: 0, unchanged: 2, removed: 0 });
    expect(await imageCount(tenantId)).toBe(imagesWithCovers);

    await writeFile(join(directory, 'news.json'), JSON.stringify([post({ title: 'Título novo' }), post({ slug: 'rascunho', title: 'Rascunho', status: 'published', publishedAt: '2026-01-11T12:00:00-03:00' })]));
    const third = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(third.report.newsPost).toEqual({ created: 0, updated: 2, unchanged: 0, removed: 0 });
    const after = (await content.listPosts.execute({ companyId: tenantId })).data;
    expect(after.find((item) => item.slug === 'primeiro-post')?.title).toBe('Título novo');
    expect(after.find((item) => item.slug === 'rascunho')?.status).toBe('published');
    expect(after).toHaveLength(2);
    expect(await imageCount(tenantId)).toBe(imagesWithCovers);
  });

  test('images written in a post body are uploaded once and become links in the text', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const content = createReservadaContentModule({ database, environment }).useCases;
    await writeFile(join(directory, 'photos/body.png'), Buffer.from(BLUE_PIXEL, 'base64'));
    const entry = { slug: 'com-fotos', title: 'Com fotos', excerpt: 'Resumo', body: 'Antes\n\n![Foto do meio](photos/body.png)\n\nDepois', status: 'published', publishedAt: '2026-01-12T12:00:00-03:00' };
    await writeFile(join(directory, 'news.json'), JSON.stringify([entry]));
    const before = await imageCount(tenantId);
    await importer.import({ directory, isDryRun: false, owner: OWNER });
    const summary = (await content.listPosts.execute({ companyId: tenantId, search: 'com-fotos' })).data.find((item) => item.slug === 'com-fotos');
    const saved = await content.getPost.execute({ companyId: tenantId, id: summary?.id ?? '' });
    expect(saved.body).toMatch(/^Antes\n\n!\[Foto do meio\]\(https?:\/\/[^)]+\)\n\nDepois$/);
    expect(await imageCount(tenantId)).toBe(before + 1);

    const again = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(again.report.newsPost).toEqual({ created: 0, updated: 0, unchanged: 1, removed: 0 });
    expect(await imageCount(tenantId)).toBe(before + 1);

    await writeFile(join(directory, 'news.json'), JSON.stringify([{ ...entry, body: '![Sumiu](photos/nao-existe.png)' }]));
    await expect(importer.import({ directory, isDryRun: true, owner: OWNER })).rejects.toBeInstanceOf(TenantPackInvalidError);
  });

  test('a legacy tenant.json newsPost still imports as a draft', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    await writeFile(join(directory, 'news.json'), '[]');
    await writeFile(join(directory, 'tenant.json'), JSON.stringify(tenant({ newsPost: { slug: 'legado', title: 'Legado', excerpt: 'r', body: 'b', tags: [], authorName: 'Equipe' } })));
    await importer.import({ directory, isDryRun: false, owner: OWNER });
    const legacy = (await createReservadaContentModule({ database, environment }).useCases.listPosts.execute({ companyId: tenantId })).data.find((item) => item.slug === 'legado');
    expect(legacy?.status).toBe('draft');
  });

  test('the pack sets the coupon campaign, the default palette and the ambient sound; a second run leaves them alone', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const campaign = { title: 'Desconto de abertura', text: 'Ganhe 20%.', discountPercent: 20, validFrom: '2026-12-11', validTo: '2027-02-09', couponCode: '', isActive: true, terms: '', leadTag: 'cupom-abertura' };
    const base = tenant();
    const withExtras = tenant({
      campaign, defaultThemePresetId: 'quente',
      siteSettings: { ...base.siteSettings, ambientSound: { isEnabled: true }, stay: { checkIn: '', checkOut: '', breakfast: '', notice: 'Pacotes de fim de semana.' },
        themePresets: [{ id: 'quente', label: 'Quente', tokens: { primaryColor: '#0f6f79', accentColor: '#f7c8b4', backgroundColor: '#fde4d9', surfaceColor: '#fff6f0', inkColor: '#23343a' } }] },
    });
    await writeFile(join(directory, 'tenant.json'), JSON.stringify(withExtras));
    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report.campaign.created).toBe(1);
    expect(first.report.theme.created).toBe(1);
    const stored = await new TenantsService(database).findBySlug(SLUG);
    expect(stored.siteSettings.theme?.primaryColor).toBe('#0f6f79');
    expect(stored.siteSettings.ambientSound).toEqual({ isEnabled: true });
    expect(stored.siteSettings.stay?.notice).toBe('Pacotes de fim de semana.');
    const { CampaignSiteService } = await import('@/modules/campaigns/campaignSite.service');
    const { createBareCouponModule } = await import('@/modules/campaigns/couponsModule');
    const saved = await new CampaignSiteService(createBareCouponModule(database)).readPackCampaign({ tenantId, timezone: 'America/Sao_Paulo' });
    if (!saved) throw new Error('the pack campaign was not stored');
    expect([saved.discountPercent, saved.validTo, saved.isActive]).toEqual([20, '2027-02-09', true]);
    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect([second.report.campaign.unchanged, second.report.theme.unchanged, second.report.tenant.unchanged]).toEqual([1, 1, 1]);
  });

  test('an imposed palette and the logo option replace the saved light theme, keep the rest, and a second run changes nothing', async () => {
    const base = tenant();
    const presets = [
      { id: 'quente', label: 'Quente', tokens: { primaryColor: '#0f6f79', accentColor: '#f7c8b4', backgroundColor: '#fde4d9', surfaceColor: '#fff6f0', inkColor: '#23343a' } },
      { id: 'campo', label: 'Campo', tokens: { primaryColor: '#1b4026', accentColor: '#dfe9e2', backgroundColor: '#faf8f4', surfaceColor: '#ffffff', inkColor: '#2d2d2d', lineColor: '#dfe3da' } },
    ];
    await writeFile(join(directory, 'tenant.json'), JSON.stringify(tenant({ themePresetId: 'campo', isLogoFollowingTheme: true, siteSettings: { ...base.siteSettings, themePresets: presets } })));
    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report.theme.updated).toBe(1);
    const stored = (await new TenantsService(database).findBySlug(SLUG)).siteSettings.theme;
    expect([stored?.primaryColor, stored?.lineColor, stored?.isLogoFollowingTheme]).toEqual(['#1b4026', '#dfe3da', true]);
    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(second.report.theme.updated).toBe(0);
  });

  test('the pack stores its own ambient audio by bytes: idempotent, replaced only when the file changes, and the path never reaches the settings', async () => {
    const base = tenant();
    const tenantWithAudio = (audioFile: string) => tenant({ siteSettings: { ...base.siteSettings, ambientSound: { isEnabled: true, audioFile } } });
    const tone = (seed: number) => Buffer.concat([Buffer.from('ID3\u0003\u0000\u0000'), Buffer.alloc(512, seed)]);
    await mkdir(join(directory, 'audio'), { recursive: true });
    await writeFile(join(directory, 'audio/ambient.mp3'), tone(1));
    await writeFile(join(directory, 'tenant.json'), JSON.stringify(tenantWithAudio('audio/ambient.mp3')));
    const tenantsService = new TenantsService(database);
    const tenantId = (await tenantsService.findBySlug(SLUG)).id;
    const imagesBefore = await imageCount(tenantId);

    const first = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(first.report.brand.created).toBe(1);
    const stored = (await tenantsService.findBySlug(SLUG)).siteSettings.ambientSound;
    expect(stored).toEqual({ isEnabled: true, audioId: expect.any(String) });
    expect(await imageCount(tenantId)).toBe(imagesBefore + 1);

    const second = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect([second.report.brand.unchanged, second.report.brand.created, second.report.brand.updated]).toEqual([2, 0, 0]);
    expect((await tenantsService.findBySlug(SLUG)).siteSettings.ambientSound?.audioId).toBe(stored?.audioId);
    expect(await imageCount(tenantId)).toBe(imagesBefore + 1);

    await writeFile(join(directory, 'audio/ambient.mp3'), tone(2));
    const third = await importer.import({ directory, isDryRun: false, owner: OWNER });
    expect(third.report.brand.updated).toBe(1);
    const replaced = (await tenantsService.findBySlug(SLUG)).siteSettings.ambientSound;
    expect(replaced?.audioId).not.toBe(stored?.audioId);
    expect(await imageCount(tenantId)).toBe(imagesBefore + 1);
  });

  test('an ambient audio that is not audio, or sits outside brand/ and audio/, refuses the whole pack', async () => {
    const base = tenant();
    await writeFile(join(directory, 'audio/fake.mp3'), Buffer.from(RED_PIXEL, 'base64'));
    const attempt = async (audioFile: string) => {
      await writeFile(join(directory, 'tenant.json'), JSON.stringify(tenant({ siteSettings: { ...base.siteSettings, ambientSound: { isEnabled: true, audioFile } } })));
      return importer.import({ directory, isDryRun: true, owner: OWNER }).then(() => undefined, (error: unknown) => error);
    };
    expect(await attempt('audio/fake.mp3')).toBeInstanceOf(TenantPackInvalidError);
    expect(await attempt('photos/hero.png')).toBeInstanceOf(TenantPackInvalidError);
    expect(await attempt('audio/../tenant.json')).toBeInstanceOf(TenantPackInvalidError);
  });

  test('an invalid pack is refused with every problem at once and nothing is written', async () => {
    const broken = await mkdtemp(join(tmpdir(), 'tenant-pack-bad-'));
    try {
      await mkdir(join(broken, 'photos'));
      await writeFile(join(broken, 'photos/fake.png'), 'not an image');
      await writeFile(join(broken, 'tenant.json'), JSON.stringify(tenant({ slug: 'pacote-quebrado', photos: { hero: ['photos/fake.png', '../fora.png'], gallery: [] }, brand: { logo: 'brand/ausente.svg' } })));
      await writeFile(join(broken, 'packages.json'), JSON.stringify([...packages(), ...packages()].map((item) => ({ ...item, photoFile: undefined }))));
      await writeFile(join(broken, 'faq.json'), JSON.stringify([{ question: '', answer: 'x' }]));
      const error = await importer.import({ directory: broken, isDryRun: false, owner: OWNER }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(TenantPackInvalidError);
      const files = (error as TenantPackInvalidError).issues.map((issue) => issue.file);
      expect(files).toContain('faq.json');
      expect(files).toContain('packages.json');
      expect(files.filter((file) => file.startsWith('tenant.json photos')).length).toBe(2);
      expect(files).toContain('tenant.json brand.logo');
      expect(await new TenantsService(database).findBySlugOrUndefined('pacote-quebrado')).toBeUndefined();
    } finally {
      await rm(broken, { recursive: true, force: true });
    }
  });
});
