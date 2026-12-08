// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyService } from '@/modules/company/company.service';
import { joinSitePath } from '@/modules/site/sitePath';
import { isWelcomeSurpriseEnabled } from '@/modules/tenants/companySwitches';
import type { ActorParams, Tenant, TenantsService } from '@/modules/tenants/tenants.service';
import type { TranslationLookup } from '@/modules/translations/translations.service';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { readLocalClock } from '@/shared/time/dates';

import { LEGAL_PAGE_KINDS, LEGAL_PAGE_SLUG, LEGAL_TEMPLATE_UPDATED_ON, type LegalPageKind } from './legal.constant';
import type { LegalPageView } from './legal.types';
import { describeLegalDate, legalTextOf } from './legalText';
import { legalTemplateOf } from './legalTemplates';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { buildLegalValues, fillLegalTemplate } from './legalValues';

export type RenderLegalPageParams = {
  readonly tenant: Tenant;
  readonly kind: LegalPageKind;
  readonly locale?: SiteLocale;
  // The company's translations in `locale` (see TranslationsService.lookup); without them an owner text is served in Portuguese.
  readonly translations?: TranslationLookup;
  readonly useTemplate?: boolean;
};

function translatedBodyOf(params: { readonly lookup: TranslationLookup | undefined; readonly kind: LegalPageKind }): string | undefined {
  const value = params.lookup?.fieldsOf('site', 'site')?.[`legalPages.${params.kind}.body`];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export type StaffLegalPage = {
  readonly kind: LegalPageKind;
  readonly slug: string;
  readonly title: string;
  readonly isCustom: boolean;
  readonly body: string;
  readonly updatedOn: string;
  readonly updatedLabel: string;
  // The generic text filled with the company's data: the starting point the owner can copy and edit.
  readonly templateMarkdown: string;
};

export class LegalPagesService {
  constructor(
    private readonly tenantsService: TenantsService,
    private readonly companyService: CompanyService,
    private readonly site: { readonly publicBaseUrl: string; readonly siteBasePath: string },
  ) {}

  // Override + translation = the translation; override without translation = the company's Portuguese text (isFallback); no override = the generic template in the locale.
  async render(params: RenderLegalPageParams): Promise<LegalPageView> {
    const { tenant, kind } = params;
    const locale = params.locale ?? DEFAULT_SITE_LOCALE;
    const profile = await this.companyService.getProfile(tenant.id);
    const custom = params.useTemplate ? undefined : tenant.siteSettings.legalPages?.[kind];
    const isCustom = custom !== undefined && custom.body.trim() !== '';
    const translated = isCustom && locale !== DEFAULT_SITE_LOCALE ? translatedBodyOf({ lookup: params.translations, kind }) : undefined;
    const isFallback = isCustom && locale !== DEFAULT_SITE_LOCALE && translated === undefined;
    const bodyLocale: SiteLocale = isFallback ? DEFAULT_SITE_LOCALE : locale;
    const template = isCustom ? (translated ?? custom.body) : legalTemplateOf(kind, locale, { isWelcomeSurpriseEnabled: isWelcomeSurpriseEnabled(tenant.siteSettings) });
    const values = buildLegalValues({ displayName: tenant.name, profile, siteUrl: this.siteUrl(), locale: bodyLocale, bookingRules: resolveBookingRules(tenant.siteSettings.bookingRules) });
    const updatedOn = isCustom ? custom.updatedOn : LEGAL_TEMPLATE_UPDATED_ON;
    const text = legalTextOf(locale);
    return {
      kind, slug: LEGAL_PAGE_SLUG[kind], title: text.titles[kind], description: text.descriptions[kind](tenant.name),
      markdown: fillLegalTemplate({ template, values }),
      updatedOn, updatedLabel: describeLegalDate({ isoDate: updatedOn, locale }), isCustom, locale, isFallback,
    };
  }

  async renderBySlug(params: { readonly tenant: Tenant; readonly slug: string; readonly locale?: SiteLocale; readonly translations?: TranslationLookup }): Promise<LegalPageView | undefined> {
    const { slug, ...rest } = params;
    const kind = LEGAL_PAGE_KINDS.find((candidate) => LEGAL_PAGE_SLUG[candidate] === slug);
    return kind ? this.render({ ...rest, kind }) : undefined;
  }

  async listForStaff(tenantId: string): Promise<StaffLegalPage[]> {
    const tenant = await this.tenantsService.findById(tenantId);
    return Promise.all(LEGAL_PAGE_KINDS.map(async (kind) => {
      const [current, template] = await Promise.all([this.render({ tenant, kind }), this.render({ tenant, kind, useTemplate: true })]);
      const stored = tenant.siteSettings.legalPages?.[kind];
      return {
        kind, slug: current.slug, title: current.title, isCustom: current.isCustom, body: stored?.body ?? '',
        updatedOn: current.updatedOn, updatedLabel: current.updatedLabel, templateMarkdown: template.markdown,
      };
    }));
  }

  // Empty text removes the owner's version and the page goes back to the generic template.
  async saveOverride(params: ActorParams & { readonly kind: LegalPageKind; readonly body: string }): Promise<StaffLegalPage> {
    const body = params.body.trim();
    const { timezone } = await this.tenantsService.findById(params.tenantId);
    const today = readLocalClock({ now: new Date(), timezone }).date;
    await this.tenantsService.mutateSiteSettings({
      ...params,
      mutate: async (current) => {
        const { [params.kind]: _previous, ...others } = current.legalPages ?? {};
        const legalPages = body === '' ? others : { ...others, [params.kind]: { body, updatedOn: today } };
        const { legalPages: _all, ...rest } = current;
        return Object.keys(legalPages).length === 0 ? rest : { ...rest, legalPages };
      },
    });
    const saved = (await this.listForStaff(params.tenantId)).find((page) => page.kind === params.kind);
    if (!saved) throw new Error('legal page missing after save');
    return saved;
  }

  siteUrl(): string {
    const base = joinSitePath({ basePath: this.site.siteBasePath, path: '' });
    return `${this.site.publicBaseUrl.replace(/\/$/, '')}${base}`;
  }
}

