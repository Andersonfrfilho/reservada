// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type CompanyAddress = {
  postalCode: string; street: string; streetNumber: string; complement: string; district: string; city: string; state: string;
};

export type CompanyProfile = {
  tradeName: string; legalName: string; taxId: string; municipalRegistration: string; stateRegistration: string;
  email: string; phone: string; address: CompanyAddress;
};

export type FontPair = { readonly id: string; readonly label: string; readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null };
export type CompanyTheme = {
  primaryColor: string | null; accentColor: string | null; backgroundColor: string | null; surfaceColor: string | null;
  inkColor: string | null; lineColor: string | null; onPrimaryColor: string | null; fontPairId: string;
  // The night palette (complete or absent) and whether the logo takes the theme colors.
  dark: ThemePresetColors | null; isLogoFollowingTheme: boolean;
};
export type ThemePresetColors = {
  readonly primaryColor: string; readonly accentColor: string; readonly backgroundColor: string; readonly surfaceColor: string; readonly inkColor: string;
  readonly lineColor?: string; readonly onPrimaryColor?: string;
};
export type ThemePreset = { readonly id: string; readonly label: string; readonly tokens: ThemePresetColors };
export type ReservationRules = { guestRescheduleMinDays: number; guestRescheduleMaxChanges: number };
export type CompanyData = { profile: CompanyProfile; theme: CompanyTheme; themePresets: readonly ThemePreset[]; isThemeTesterEnabled: boolean; fontPairs: readonly FontPair[]; reservationRules: ReservationRules; reviewUrl: string };

export type CertificateStatus = 'valid' | 'expiring' | 'expired';
export type CertificateSummary = {
  hasCertificate: boolean; subjectName?: string; subjectTaxId?: string | null; issuerName?: string; serialNumber?: string; fingerprint?: string;
  validFrom?: string; validTo?: string; uploadedAt?: string; status?: CertificateStatus; daysRemaining?: number; matchesCompanyTaxId?: boolean | null;
};

export function getCompany(): Promise<CompanyData> { return request('/company'); }

export function saveCompanyProfile(profile: CompanyProfile): Promise<CompanyProfile> {
  return request('/company', { method: 'PUT', body: profile });
}

// Empty string clears a color; the colors this form does not edit travel unchanged so a save never wipes the applied palette.
export type CompanyThemeInput = { [Key in Exclude<keyof CompanyTheme, 'dark' | 'isLogoFollowingTheme'>]: string } & { dark: ThemePresetColors | null; isLogoFollowingTheme: boolean };

// Every save sends the whole theme (the API replaces it): start from what is saved and change only what the form owns.
export function buildThemeInput(params: { readonly theme: CompanyTheme; readonly changes?: Partial<CompanyThemeInput> }): CompanyThemeInput {
  const { theme } = params;
  return {
    primaryColor: theme.primaryColor ?? '', accentColor: theme.accentColor ?? '', backgroundColor: theme.backgroundColor ?? '', surfaceColor: theme.surfaceColor ?? '',
    inkColor: theme.inkColor ?? '', lineColor: theme.lineColor ?? '', onPrimaryColor: theme.onPrimaryColor ?? '', fontPairId: theme.fontPairId,
    dark: theme.dark, isLogoFollowingTheme: theme.isLogoFollowingTheme, ...params.changes,
  };
}

export function saveCompanyTheme(theme: CompanyThemeInput): Promise<unknown> {
  return request('/company/theme', { method: 'PUT', body: theme });
}

export function applyThemePreset(presetId: string): Promise<unknown> {
  return request(`/company/theme-presets/${encodeURIComponent(presetId)}/apply`, { method: 'POST' });
}

export function removeThemePreset(presetId: string): Promise<readonly ThemePreset[]> {
  return request(`/company/theme-presets/${encodeURIComponent(presetId)}`, { method: 'DELETE' });
}

export function saveReservationRules(rules: ReservationRules): Promise<ReservationRules> {
  return request('/company/reservation-rules', { method: 'PUT', body: rules });
}

export function saveThemeTester(isEnabled: boolean): Promise<{ isThemeTesterEnabled: boolean }> {
  return request('/company/theme-tester', { method: 'PUT', body: { isEnabled } });
}

export function saveReviewLink(reviewUrl: string): Promise<{ reviewUrl: string }> {
  return request('/company/review-link', { method: 'PUT', body: { reviewUrl } });
}

export function getCertificate(): Promise<CertificateSummary> { return request('/company/certificate'); }

export function uploadCertificate(params: { readonly file: File; readonly password: string }): Promise<CertificateSummary> {
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('password', params.password);
  return request('/company/certificate', { method: 'PUT', formData });
}

export function removeCertificate(): Promise<CertificateSummary> { return request('/company/certificate', { method: 'DELETE' }); }
