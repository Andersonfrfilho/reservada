// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lookupFor, type TranslationSource } from '@/modules/translations/publicTranslations';
import type { Tenant } from '@/modules/tenants/tenants.service';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { LEGAL_SLUGS, LINKS_PATH, MENU_PATH, buildLegalDocument, buildLinksDocument, buildMenuDocument, type LegalDocument } from './legalPageDocument';
import type { LegalPagesService } from './legalPages.service';

export type LoadLocalizedLegalDocumentParams = {
  readonly tenant: Tenant;
  // `privacidade` | `termos` | `exclusao-de-dados` | `cardapio` | `links`, without the locale prefix.
  readonly path: string;
  readonly locale: SiteLocale;
  readonly legalPagesService: LegalPagesService;
  readonly translations: TranslationSource | undefined;
};

// The head (title, description) and body text of a legal path or of /cardapio in the page's language, for the server-rendered index.html.
export async function loadLocalizedLegalDocument(params: LoadLocalizedLegalDocumentParams): Promise<LegalDocument | undefined> {
  const { tenant, path, locale } = params;
  const isMenu = path === MENU_PATH;
  const isLinks = path === LINKS_PATH;
  if (!isMenu && !isLinks && !LEGAL_SLUGS.has(path)) return undefined;
  const lookup = await lookupFor({ translations: params.translations, tenantId: tenant.id, locale });
  if (isLinks) {
    const translated = lookup.fieldsOf('site', 'site')?.['tagline'];
    const tagline = locale === 'pt-BR' ? (tenant.siteSettings.tagline ?? '') : typeof translated === 'string' ? translated : '';
    return buildLinksDocument({ siteName: tenant.name, tagline, locale });
  }
  if (isMenu) {
    const translated = lookup.fieldsOf('site', 'site')?.['restaurant.summary'];
    const summary = locale === 'pt-BR' ? (tenant.siteSettings.restaurant?.summary ?? '') : typeof translated === 'string' ? translated : '';
    return buildMenuDocument({ siteName: tenant.name, summary, locale });
  }
  const view = await params.legalPagesService.renderBySlug({ tenant, slug: path, locale, translations: lookup });
  return view ? buildLegalDocument({ view, siteName: tenant.name, locale }) : undefined;
}
