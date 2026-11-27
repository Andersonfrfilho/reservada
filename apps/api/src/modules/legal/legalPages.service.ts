// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyService } from '@/modules/company/company.service';
import { joinSitePath } from '@/modules/site/sitePath';
import type { ActorParams, Tenant, TenantsService } from '@/modules/tenants/tenants.service';
import { readLocalClock } from '@/shared/time/dates';

import { LEGAL_PAGE_KINDS, LEGAL_PAGE_SLUG, LEGAL_PAGE_TITLE, LEGAL_TEMPLATE_UPDATED_ON, type LegalPageKind } from './legal.constant';
import type { LegalPageView } from './legal.types';
import { legalTemplateOf } from './legalTemplates';
import { buildLegalValues, fillLegalTemplate } from './legalValues';

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] as const;

const DESCRIPTION: Readonly<Record<LegalPageKind, (name: string) => string>> = {
  privacy: (name) => `Como ${name} trata os seus dados pessoais, para quê, por quanto tempo e como exercer os seus direitos (LGPD).`,
  terms: (name) => `Regras de uso do site e do atendimento por WhatsApp de ${name}: reservas, preços, cancelamento e responsabilidades.`,
  deletion: (name) => `Como pedir a exclusão dos seus dados em ${name}, o que é apagado, o que a lei manda guardar e em quanto tempo respondemos.`,
};

export function describeIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${day} de ${MONTH_NAMES[(month ?? 1) - 1]} de ${year}`;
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

  async render(params: { readonly tenant: Tenant; readonly kind: LegalPageKind; readonly useTemplate?: boolean }): Promise<LegalPageView> {
    const { tenant, kind } = params;
    const profile = await this.companyService.getProfile(tenant.id);
    const values = buildLegalValues({ displayName: tenant.name, profile, siteUrl: this.siteUrl() });
    const custom = params.useTemplate ? undefined : tenant.siteSettings.legalPages?.[kind];
    const isCustom = custom !== undefined && custom.body.trim() !== '';
    const updatedOn = isCustom ? custom.updatedOn : LEGAL_TEMPLATE_UPDATED_ON;
    return {
      kind, slug: LEGAL_PAGE_SLUG[kind], title: LEGAL_PAGE_TITLE[kind], description: DESCRIPTION[kind](tenant.name),
      markdown: fillLegalTemplate({ template: isCustom ? custom.body : legalTemplateOf(kind), values }),
      updatedOn, updatedLabel: describeIsoDate(updatedOn), isCustom,
    };
  }

  async renderBySlug(params: { readonly tenant: Tenant; readonly slug: string }): Promise<LegalPageView | undefined> {
    const kind = LEGAL_PAGE_KINDS.find((candidate) => LEGAL_PAGE_SLUG[candidate] === params.slug);
    return kind ? this.render({ tenant: params.tenant, kind }) : undefined;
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

