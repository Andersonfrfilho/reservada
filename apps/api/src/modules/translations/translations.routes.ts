// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { isTranslatedLocale, parseSiteLocale, TRANSLATED_SITE_LOCALES, type TranslatedSiteLocale } from '@/shared/i18n/siteLocales';
import { isTranslatableEntityType, TRANSLATABLE_ENTITY_TYPES, type TranslatableEntityType } from '@/shared/i18n/translatableFields';

import type { TranslationProvider } from './translationProvider';
import { buildTranslationsEditor, findEditorEntity, type EditorEntity, type EditorField, type EditorSources } from './translationsEditor';
import type { TranslationsService } from './translations.service';

const TAG = 'Traduções do site';
const MAXIMUM_TEXT_LENGTH = 60_000;
const autoLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

const fieldsBodySchema = z.object({
  fields: z.record(z.string().max(120), z.union([z.string().max(MAXIMUM_TEXT_LENGTH), z.array(z.string().max(400)).max(20)])),
});
const autoBodySchema = z.object({ locales: z.array(z.enum(TRANSLATED_SITE_LOCALES)).min(1).optional(), overwrite: z.boolean().default(false) });

export type TranslationsRoutesDependencies = {
  readonly translations: TranslationsService;
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly sources: EditorSources;
  readonly provider: TranslationProvider | undefined;
};

function readEntity(params: Record<string, string | undefined>): { readonly entityType: TranslatableEntityType; readonly entityKey: string } {
  const entityType = params['entityType'];
  const entityKey = params['entityKey'] ?? '';
  if (!isTranslatableEntityType(entityType) || entityKey === '' || entityKey.length > 120) throw new NotFoundError('Texto não encontrado');
  return { entityType, entityKey };
}

function readLocale(value: string | undefined): TranslatedSiteLocale {
  const locale = parseSiteLocale(value);
  if (!isTranslatedLocale(locale)) throw new NotFoundError('Idioma não encontrado');
  return locale;
}

function missingFields(params: { readonly entity: EditorEntity; readonly locale: TranslatedSiteLocale; readonly overwrite: boolean }): EditorField[] {
  return params.entity.fields.filter((field) => params.overwrite || field.translations[params.locale] === undefined);
}

type AutoTranslateParams = { readonly entity: EditorEntity; readonly locale: TranslatedSiteLocale; readonly overwrite: boolean; readonly provider: TranslationProvider };

// Lists go item by item; markdown fields are sent apart so the provider keeps the formatting.
async function autoTranslate({ entity, locale, overwrite, provider }: AutoTranslateParams): Promise<Record<string, string | string[]>> {
  const fields = missingFields({ entity, locale, overwrite });
  const current: Record<string, string | string[]> = {};
  for (const field of entity.fields) {
    const value = field.translations[locale];
    if (value !== undefined) current[field.path] = typeof value === 'string' ? value : [...value];
  }
  const plain = fields.filter((field) => field.kind !== 'markdown');
  const markdown = fields.filter((field) => field.kind === 'markdown');
  const flatten = (list: readonly EditorField[]): string[] => list.flatMap((field) => (typeof field.source === 'string' ? [field.source] : [...field.source]));
  const [plainOut, markdownOut] = await Promise.all([
    plain.length === 0 ? Promise.resolve([]) : provider.translate({ texts: flatten(plain), target: locale, isMarkdown: false }),
    markdown.length === 0 ? Promise.resolve([]) : provider.translate({ texts: flatten(markdown), target: locale, isMarkdown: true }),
  ]);
  const assign = (list: readonly EditorField[], output: readonly string[]): void => {
    let index = 0;
    for (const field of list) {
      const size = typeof field.source === 'string' ? 1 : field.source.length;
      const slice = output.slice(index, index + size);
      index += size;
      current[field.path] = typeof field.source === 'string' ? slice[0] ?? '' : slice;
    }
  };
  assign(plain, plainOut);
  assign(markdown, markdownOut);
  return current;
}

// Panel > Traduções (settings:manage): the company's site texts in English, Spanish and Chinese.
export function buildTranslationsRoutes({ translations, tenantsService, sources, provider }: TranslationsRoutesDependencies): RouteDefinition[] {
  const staff = { auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG } as const;
  async function loadEntity(tenantId: string, entity: { readonly entityType: TranslatableEntityType; readonly entityKey: string }): Promise<EditorEntity> {
    const tenant = await tenantsService.findById(tenantId);
    const found = await findEditorEntity({ tenant, sources, stored: await translations.listAll(tenantId), ...entity });
    if (found === undefined) throw new NotFoundError('Texto não encontrado');
    return found;
  }
  return [
    defineRoute({
      ...staff, method: 'GET', path: '/v1/translations', summary: 'Textos do site em outros idiomas',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const tenant = await tenantsService.findById(tenantId);
        const entities = await buildTranslationsEditor({ tenant, sources, stored: await translations.listAll(tenantId) });
        return { data: { locales: TRANSLATED_SITE_LOCALES, entityTypes: TRANSLATABLE_ENTITY_TYPES, isAutoTranslateAvailable: provider !== undefined, entities } };
      },
    }),
    defineRoute({
      ...staff, method: 'PUT', path: '/v1/translations/:entityType/:entityKey/:locale', summary: 'Salvar os textos de um item num idioma', bodySchema: fieldsBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const entity = readEntity(context.params);
        const locale = readLocale(context.params['locale']);
        await loadEntity(actor.tenantId, entity);
        await translations.save({ tenantId: actor.tenantId, ...entity, locale, fields: context.body.fields, actorId: actor.actorId, ip: actor.ip });
        return { data: await loadEntity(actor.tenantId, entity) };
      },
    }),
    defineRoute({
      ...staff, method: 'POST', path: '/v1/translations/:entityType/:entityKey/auto', summary: 'Traduzir automaticamente os textos que faltam', bodySchema: autoBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        if (provider === undefined) throw new ValidationError('A tradução automática não está configurada', { field: 'provider' });
        autoLimiter.consume(`${actor.tenantId}:${actor.actorId}`);
        const target = readEntity(context.params);
        const entity = await loadEntity(actor.tenantId, target);
        const locales = context.body.locales ?? TRANSLATED_SITE_LOCALES;
        const results = await Promise.all(locales.map(async (locale) => ({ locale, fields: await autoTranslate({ entity, locale, overwrite: context.body.overwrite, provider }) })));
        await Promise.all(results.map(({ locale, fields }) => translations.save({ tenantId: actor.tenantId, ...target, locale, fields, actorId: actor.actorId, ip: actor.ip })));
        return { data: await loadEntity(actor.tenantId, target) };
      },
    }),
  ];
}
