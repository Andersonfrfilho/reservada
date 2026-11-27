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
export type CompanyTheme = { primaryColor: string | null; accentColor: string | null; fontPairId: string };
export type ReservationRules = { guestRescheduleMinDays: number; guestRescheduleMaxChanges: number };
export type CompanyData = { profile: CompanyProfile; theme: CompanyTheme; fontPairs: readonly FontPair[]; reservationRules: ReservationRules; reviewUrl: string };

export type CertificateStatus = 'valid' | 'expiring' | 'expired';
export type CertificateSummary = {
  hasCertificate: boolean; subjectName?: string; subjectTaxId?: string | null; issuerName?: string; serialNumber?: string; fingerprint?: string;
  validFrom?: string; validTo?: string; uploadedAt?: string; status?: CertificateStatus; daysRemaining?: number; matchesCompanyTaxId?: boolean | null;
};

export function getCompany(): Promise<CompanyData> { return request('/company'); }

export function saveCompanyProfile(profile: CompanyProfile): Promise<CompanyProfile> {
  return request('/company', { method: 'PUT', body: profile });
}

export function saveCompanyTheme(theme: { primaryColor: string; accentColor: string; fontPairId: string }): Promise<unknown> {
  return request('/company/theme', { method: 'PUT', body: theme });
}

export function saveReservationRules(rules: ReservationRules): Promise<ReservationRules> {
  return request('/company/reservation-rules', { method: 'PUT', body: rules });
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
