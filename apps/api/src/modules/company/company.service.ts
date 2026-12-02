// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyProfiles, tenants, type ThemePreset } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { isValidCnpj, normalizeCnpj } from '@/shared/text/cnpj';
import { NotFoundError } from '@/shared/errors/AppError';
import { isDarkPalette } from '@/shared/theme/themeStyles';
import { normalizePostalCode } from '@/shared/text/postalCode';

import { CompanyTaxIdInvalidError } from './company.errors';
import type { CompanyProfile, CompanyProfileInput, CompanyThemeInput, ReservationRules } from './company.types';
import { buildPublicTheme, type PublicTheme } from './companyTheme';

type ProfileRow = typeof companyProfiles.$inferSelect;

function toProfile(params: { readonly tradeName: string; readonly row: ProfileRow | undefined }): CompanyProfile {
  const { row } = params;
  return {
    tradeName: params.tradeName, legalName: row?.legalName ?? '', taxId: row?.taxId ?? '',
    municipalRegistration: row?.municipalRegistration ?? '', stateRegistration: row?.stateRegistration ?? '',
    email: row?.email ?? '', phone: row?.phone ?? '',
    address: {
      postalCode: row?.postalCode ?? '', street: row?.street ?? '', streetNumber: row?.streetNumber ?? '', complement: row?.complement ?? '',
      district: row?.district ?? '', city: row?.city ?? '', state: row?.state ?? '',
    },
  };
}

export class CompanyService {
  constructor(private readonly database: Database, private readonly tenantsService: TenantsService) {}

  async getProfile(tenantId: string): Promise<CompanyProfile> {
    const tenant = await this.tenantsService.findById(tenantId);
    const [row] = await this.database.select().from(companyProfiles).where(eq(companyProfiles.tenantId, tenantId));
    return toProfile({ tradeName: tenant.name, row });
  }

  async findTaxId(tenantId: string): Promise<string | undefined> {
    const [row] = await this.database.select({ taxId: companyProfiles.taxId }).from(companyProfiles).where(eq(companyProfiles.tenantId, tenantId));
    return row?.taxId || undefined;
  }

  async updateProfile(params: ActorParams & { readonly input: CompanyProfileInput }): Promise<CompanyProfile> {
    const { input } = params;
    const taxId = normalizeCnpj(input.taxId);
    if (taxId !== '' && !isValidCnpj(taxId)) throw new CompanyTaxIdInvalidError();
    const values = {
      legalName: input.legalName, taxId, municipalRegistration: input.municipalRegistration, stateRegistration: input.stateRegistration,
      email: input.email, phone: input.phone.replace(/\D/g, ''), postalCode: normalizePostalCode(input.address.postalCode),
      street: input.address.street, streetNumber: input.address.streetNumber, complement: input.address.complement,
      district: input.address.district, city: input.address.city, state: input.address.state, updatedAt: new Date(),
    };
    await this.database.transaction(async (transaction) => {
      await transaction.update(tenants).set({ name: input.tradeName, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
      await transaction.insert(companyProfiles).values({ tenantId: params.tenantId, ...values }).onConflictDoUpdate({ target: companyProfiles.tenantId, set: values });
      // Field names only: the values (CNPJ, e-mail, address) never go to the audit trail.
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_PROFILE_CHANGED,
        targetKind: 'company', targetId: params.tenantId, metadata: { fields: Object.keys(values).filter((field) => field !== 'updatedAt') },
      });
    });
    return this.getProfile(params.tenantId);
  }

  async getTheme(tenantId: string): Promise<CompanyThemeInput> {
    return (await this.tenantsService.getSiteSettings(tenantId)).theme ?? {};
  }

  // Unset colors and the product font pair are stored as absent: the product look stays the default.
  async updateTheme(params: ActorParams & { readonly theme: CompanyThemeInput }): Promise<PublicTheme> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params, auditAction: AUDIT_ACTION.COMPANY_THEME_CHANGED,
      mutate: async (current) => ({ ...current, theme: params.theme }),
    });
    return buildPublicTheme(settings.theme);
  }

  async getThemePresets(tenantId: string): Promise<readonly ThemePreset[]> {
    return (await this.tenantsService.getSiteSettings(tenantId)).themePresets ?? [];
  }

  async getIsThemeTesterEnabled(tenantId: string): Promise<boolean> {
    return (await this.tenantsService.getSiteSettings(tenantId)).isThemeTesterEnabled !== false;
  }

  async updateIsThemeTesterEnabled(params: ActorParams & { readonly isEnabled: boolean }): Promise<boolean> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params, auditAction: AUDIT_ACTION.COMPANY_THEME_CHANGED,
      mutate: async (current) => ({ ...current, isThemeTesterEnabled: params.isEnabled }),
    });
    return settings.isThemeTesterEnabled !== false;
  }

  async replaceThemePresets(params: ActorParams & { readonly presets: readonly ThemePreset[] }): Promise<readonly ThemePreset[]> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params, auditAction: AUDIT_ACTION.COMPANY_THEME_CHANGED,
      mutate: async ({ themePresets: _previous, ...current }) => ({ ...current, ...(params.presets.length > 0 ? { themePresets: params.presets } : {}) }),
    });
    return settings.themePresets ?? [];
  }

  async removeThemePreset(params: ActorParams & { readonly presetId: string }): Promise<readonly ThemePreset[]> {
    const current = await this.getThemePresets(params.tenantId);
    if (!current.some((preset) => preset.id === params.presetId)) throw new NotFoundError('Paleta');
    return this.replaceThemePresets({ ...params, presets: current.filter((preset) => preset.id !== params.presetId) });
  }

  // The palette's colors become the real theme (a night palette becomes its dark side); fonts and the logo option are separate choices and stay.
  async applyThemePreset(params: ActorParams & { readonly presetId: string }): Promise<PublicTheme> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params, auditAction: AUDIT_ACTION.COMPANY_THEME_CHANGED,
      mutate: async (current) => {
        const preset = current.themePresets?.find((candidate) => candidate.id === params.presetId);
        if (!preset) throw new NotFoundError('Paleta');
        const { theme } = current;
        const kept = { ...(theme?.fontPairId ? { fontPairId: theme.fontPairId } : {}), ...(theme?.isLogoFollowingTheme ? { isLogoFollowingTheme: true } : {}) };
        // A night palette fills the dark slot and leaves the light colors alone; any other palette replaces the light ones and keeps the night palette.
        if (isDarkPalette(preset.tokens)) return { ...current, theme: { ...theme, dark: { ...preset.tokens } } };
        return { ...current, theme: { ...preset.tokens, ...kept, ...(theme?.dark ? { dark: theme.dark } : {}) } };
      },
    });
    return buildPublicTheme(settings.theme);
  }

  async getReviewUrl(tenantId: string): Promise<string> {
    return (await this.tenantsService.getSiteSettings(tenantId)).reviewUrl ?? '';
  }

  // Empty removes the link (the review e-mail then stops being sent). The address itself is not audited, only that it changed.
  async updateReviewUrl(params: ActorParams & { readonly reviewUrl: string }): Promise<string> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params, auditAction: AUDIT_ACTION.COMPANY_REVIEW_LINK_CHANGED,
      mutate: async ({ reviewUrl: _previous, ...current }) => ({ ...current, ...(params.reviewUrl ? { reviewUrl: params.reviewUrl } : {}) }),
    });
    return settings.reviewUrl ?? '';
  }

  async getReservationRules(tenantId: string): Promise<ReservationRules> {
    const tenant = await this.tenantsService.findById(tenantId);
    return { guestRescheduleMinDays: tenant.guestRescheduleMinDays, guestRescheduleMaxChanges: tenant.guestRescheduleMaxChanges };
  }

  async updateReservationRules(params: ActorParams & { readonly rules: ReservationRules }): Promise<ReservationRules> {
    await this.database.transaction(async (transaction) => {
      await transaction.update(tenants).set({ ...params.rules, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_RESERVATION_RULES_CHANGED,
        targetKind: 'company', targetId: params.tenantId, metadata: { ...params.rules },
      });
    });
    return this.getReservationRules(params.tenantId);
  }
}
