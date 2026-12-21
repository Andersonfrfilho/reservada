// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

import { createLinkSchema, type CreateLinkData } from '@adatechnology/link-hub-contracts';
import { whatsAppQuickReplyInputSchema, type WhatsAppQuickReplyInput } from '@adatechnology/meta-whatsapp-contracts';
import type { ZodType } from 'zod';

import { classifyTenantMedia } from '@/modules/media/tenantMedia.store';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import { findPackTranslationIssues } from './tenantPack.translationsIssues';
import {
  PUBLIC_BASE_URL_PLACEHOLDER, botTextsFileSchema, faqFileSchema, addonFileSchema, suggestionRuleFileSchema, menuItemFileSchema, newsFileSchema, packageFileSchema, tenantFileSchema, NEWS_STATUS,
  type AddonFile, type SuggestionRuleFile, type BotTextsFile, type FaqFile, type MenuItemFile, type NewsFile, type PackageFile, type TenantFile,
} from './tenantPack.schema';
import { listBodyImagePaths } from './tenantPack.newsImages';

export type TenantPackIssue = { readonly file: string; readonly message: string };

export type TenantPack = {
  readonly tenant: TenantFile;
  readonly packages: PackageFile;
  readonly menuItems: MenuItemFile;
  readonly addons: AddonFile;
  readonly suggestionRules: SuggestionRuleFile;
  readonly faq: FaqFile;
  readonly quickReplies: readonly WhatsAppQuickReplyInput[];
  // links.json: buttons of the bio links page; optional.
  readonly links: readonly CreateLinkData[];
  readonly botTexts: BotTextsFile;
  // news.json plus the legacy tenant.json newsPost (as a draft), by slug.
  readonly news: NewsFile;
  // Validated bytes of every referenced image, by the path written in the pack.
  readonly images: ReadonlyMap<string, Uint8Array>;
};

export class TenantPackInvalidError extends DomainError {
  constructor(readonly issues: readonly TenantPackIssue[]) {
    super({ code: ERROR_CODES.TENANT_PACK_INVALID, message: `Pacote da empresa inválido (${issues.length} problema(s))`, status: 400, details: issues });
  }
}

type ImageUse = { readonly file: string; readonly path: string; readonly allowVector: boolean; readonly isAudio?: boolean };

// Reads and validates the whole pack, collecting every problem before failing (nothing is written by the reader).
export async function readTenantPack(params: { readonly directory: string; readonly publicBaseUrl: string }): Promise<TenantPack> {
  const issues: TenantPackIssue[] = [];
  const root = existsSync(params.directory) ? realpathSync(params.directory) : undefined;
  if (!root) throw new TenantPackInvalidError([{ file: '.', message: 'Diretório do pacote não existe' }]);

  const parse = async <TOutput>(file: string, schema: ZodType<TOutput>, fallback: TOutput | undefined, transform?: (text: string) => string): Promise<TOutput | undefined> => {
    const handle = Bun.file(join(root, file));
    if (!(await handle.exists())) {
      if (fallback === undefined) issues.push({ file, message: 'Arquivo obrigatório não encontrado' });
      return fallback;
    }
    try {
      const result = schema.safeParse(JSON.parse(transform ? transform(await handle.text()) : await handle.text()));
      if (result.success) return result.data;
      issues.push(...result.error.issues.map((issue) => ({ file, message: `${issue.path.join('.') || '(raiz)'}: ${issue.message}` })));
    } catch {
      issues.push({ file, message: 'JSON ilegível' });
    }
    return undefined;
  };

  const tenant = await parse('tenant.json', tenantFileSchema, undefined, (text) => text.replaceAll(PUBLIC_BASE_URL_PLACEHOLDER, params.publicBaseUrl));
  const packages = await parse('packages.json', packageFileSchema, []);
  const menuItems = await parse('menuItems.json', menuItemFileSchema, []);
  const addons = await parse('addons.json', addonFileSchema, { groups: [], addons: [] });
  const suggestionRules = await parse('suggestionRules.json', suggestionRuleFileSchema, []);
  const faq = await parse('faq.json', faqFileSchema, []);
  const botTexts = await parse('botTexts.json', botTextsFileSchema, {});
  const newsFromFile = await parse('news.json', newsFileSchema, []);
  const news = tenant && newsFromFile ? mergeLegacyNewsPost({ tenant, news: newsFromFile }) : undefined;
  const quickReplies = await readQuickReplies({ root, issues });
  const links = await readLinks({ root, issues });

  const pack = tenant && packages && menuItems && addons && suggestionRules && faq && botTexts && news ? { tenant, packages, menuItems, addons, suggestionRules, faq, quickReplies, links, botTexts, news } : undefined;
  const images = tenant && packages ? await readImages({ root, uses: listImageUses({ tenant, packages, news: news ?? [] }), issues }) : new Map<string, Uint8Array>();
  issues.push(...findDuplicates({ tenant, packages, menuItems, addons, faq, quickReplies, news }), ...findPackTranslationIssues({ tenant, packages, menuItems, addons, faq }));
  if (issues.length > 0 || !pack) throw new TenantPackInvalidError(issues);
  return { ...pack, images };
}

// Works with any zod major (the SDK contracts and the app may differ): only `safeParse` is used.
type ListEntrySchema<TEntry> = {
  safeParse(value: unknown): { success: true; data: TEntry } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
};

// Optional list file: absent = empty; each invalid entry becomes an issue and is skipped.
async function readOptionalList<TEntry>(params: { readonly root: string; readonly file: string; readonly schema: ListEntrySchema<TEntry>; readonly issues: TenantPackIssue[] }): Promise<TEntry[]> {
  const { file, issues } = params;
  const handle = Bun.file(join(params.root, file));
  if (!(await handle.exists())) return [];
  try {
    const raw: unknown = JSON.parse(await handle.text());
    if (!Array.isArray(raw)) {
      issues.push({ file, message: 'Esperado uma lista' });
      return [];
    }
    return raw.flatMap((entry, index) => {
      const result = params.schema.safeParse(entry);
      if (result.success) return [result.data];
      issues.push(...result.error.issues.map((issue) => ({ file, message: `${index}.${issue.path.map(String).join('.')}: ${issue.message}` })));
      return [];
    });
  } catch {
    issues.push({ file, message: 'JSON ilegível' });
    return [];
  }
}

function readLinks(params: { readonly root: string; readonly issues: TenantPackIssue[] }): Promise<CreateLinkData[]> {
  return readOptionalList({ ...params, file: 'links.json', schema: createLinkSchema });
}

function readQuickReplies(params: { readonly root: string; readonly issues: TenantPackIssue[] }): Promise<WhatsAppQuickReplyInput[]> {
  return readOptionalList({ ...params, file: 'quickReplies.json', schema: whatsAppQuickReplyInputSchema });
}

function mergeLegacyNewsPost(params: { readonly tenant: TenantFile; readonly news: NewsFile }): NewsFile {
  const { newsPost } = params.tenant;
  if (!newsPost || params.news.some((post) => post.slug === newsPost.slug)) return params.news;
  return [...params.news, { ...newsPost, status: NEWS_STATUS.DRAFT }];
}

function listImageUses(pack: { readonly tenant: TenantFile; readonly packages: PackageFile; readonly news: NewsFile }): ImageUse[] {
  const { brand, photos } = pack.tenant;
  const audioFile = pack.tenant.siteSettings.ambientSound?.audioFile;
  return [
    ...(audioFile ? [{ file: 'tenant.json siteSettings.ambientSound.audioFile', path: audioFile, allowVector: false, isAudio: true }] : []),
    ...Object.entries(brand).flatMap(([slot, path]) => (path ? [{ file: `tenant.json brand.${slot}`, path, allowVector: true }] : [])),
    ...photos.hero.map((path) => ({ file: 'tenant.json photos.hero', path, allowVector: false })),
    ...photos.gallery.map((path) => ({ file: 'tenant.json photos.gallery', path, allowVector: false })),
    ...photos.restaurant.map((path) => ({ file: 'tenant.json photos.restaurant', path, allowVector: false })),
    ...photos.common.map((path) => ({ file: 'tenant.json photos.common', path, allowVector: false })),
    ...pack.news.flatMap((post) => (post.coverFile ? [{ file: `news.json ${post.slug}`, path: post.coverFile, allowVector: false }] : [])),
    ...pack.news.flatMap((post) => listBodyImagePaths(post.body).map((path) => ({ file: `news.json ${post.slug} (texto)`, path, allowVector: false }))),
    ...pack.packages.flatMap((item) => (item.photoFile ? [{ file: `packages.json ${item.name}`, path: item.photoFile, allowVector: false }] : [])),
    ...pack.packages.flatMap((item) => (item.details?.content.galleryFiles ?? []).map((path) => ({ file: `packages.json ${item.name} galleryFiles`, path, allowVector: false }))),
  ];
}

async function readImages(params: { readonly root: string; readonly uses: readonly ImageUse[]; readonly issues: TenantPackIssue[] }): Promise<Map<string, Uint8Array>> {
  const images = new Map<string, Uint8Array>();
  for (const use of params.uses) {
    const absolute = join(params.root, use.path);
    const isInside = !isAbsolute(use.path) && existsSync(absolute) && !relative(params.root, realpathSync(absolute)).startsWith('..');
    if (!isInside) {
      params.issues.push({ file: use.file, message: `Arquivo "${use.path}" não encontrado dentro do pacote` });
      continue;
    }
    const bytes = new Uint8Array(await Bun.file(absolute).arrayBuffer());
    try {
      images.set(use.path, classifyTenantMedia({ bytes, allowVector: use.allowVector, isAudio: use.isAudio === true }).bytes);
    } catch (error) {
      params.issues.push({ file: use.file, message: `Arquivo "${use.path}": ${error instanceof Error ? error.message : 'recusada'}` });
    }
  }
  return images;
}

type DuplicateCandidates = { readonly [Key in 'tenant' | 'packages' | 'menuItems' | 'addons' | 'faq' | 'quickReplies' | 'news']: TenantPack[Key] | undefined };

function findDuplicates(pack: DuplicateCandidates): TenantPackIssue[] {
  const issues: TenantPackIssue[] = [];
  const check = (file: string, label: string, keys: readonly string[]): void => {
    const seen = new Set<string>();
    for (const key of keys) {
      if (seen.has(key)) issues.push({ file, message: `${label} repetido: "${key}"` });
      seen.add(key);
    }
  };
  check('packages.json', 'Nome de pacote', (pack.packages ?? []).flatMap((item) => [item.name, ...item.formerNames]));
  check('addons.json', 'Nome de opcional', (pack.addons?.addons ?? []).map((item) => item.name));
  check('addons.json', 'Grupo', (pack.addons?.groups ?? []).map((item) => item.name));
  check('menuItems.json', 'Nome de prato', (pack.menuItems ?? []).map((item) => item.name));
  check('faq.json', 'Pergunta', (pack.faq ?? []).map((item) => item.question));
  check('quickReplies.json', 'Atalho', (pack.quickReplies ?? []).map((item) => item.shortcut));
  check('news.json', 'Slug de post', (pack.news ?? []).map((item) => item.slug));
  check('tenant.json', 'Ação do menu', (pack.tenant?.menuOptions ?? []).map((item) => item.action));
  check('tenant.json', 'Chave de unidade', (pack.tenant?.resources ?? []).map((item) => item.key));
  const resourceKeys = new Set((pack.tenant?.resources ?? []).map((item) => item.key));
  const packageNames = new Set((pack.packages ?? []).flatMap((item) => [item.name, ...item.formerNames]));
  for (const item of pack.addons?.addons ?? []) {
    for (const name of item.packageNames) if (!packageNames.has(name)) issues.push({ file: 'addons.json', message: `${item.name}: o pacote "${name}" não existe em packages.json` });
    if (item.group && !(pack.addons?.groups ?? []).some((group) => group.name === item.group)) issues.push({ file: 'addons.json', message: `${item.name}: o grupo "${item.group}" não está em groups` });
  }
  for (const segment of pack.tenant?.siteSettings.segments ?? []) {
    for (const name of segment.packageNames) if (!packageNames.has(name)) issues.push({ file: 'tenant.json', message: `segmento ${segment.slug}: o pacote "${name}" não existe em packages.json` });
  }
  for (const item of pack.packages ?? []) {
    for (const key of item.resources) if (!resourceKeys.has(key)) issues.push({ file: 'packages.json', message: `${item.name}: unidade "${key}" não existe em tenant.json resources` });
  }
  return issues;
}
