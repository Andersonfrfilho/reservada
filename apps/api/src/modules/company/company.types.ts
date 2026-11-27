// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ThemeSettings } from '@/infra/database/schema';

export type CompanyAddress = {
  readonly postalCode: string;
  readonly street: string;
  readonly streetNumber: string;
  readonly complement: string;
  readonly district: string;
  readonly city: string;
  readonly state: string;
};

export type CompanyProfileInput = {
  readonly tradeName: string;
  readonly legalName: string;
  readonly taxId: string;
  readonly municipalRegistration: string;
  readonly stateRegistration: string;
  readonly email: string;
  readonly phone: string;
  readonly address: CompanyAddress;
};

export type CompanyProfile = CompanyProfileInput;

export type CompanyThemeInput = ThemeSettings;

export type CertificateStatus = 'valid' | 'expiring' | 'expired';

export type CertificateSummary = {
  readonly hasCertificate: boolean;
  readonly subjectName?: string;
  readonly subjectTaxId?: string | null;
  readonly issuerName?: string;
  readonly serialNumber?: string;
  readonly fingerprint?: string;
  readonly validFrom?: string;
  readonly validTo?: string;
  readonly uploadedAt?: string;
  readonly status?: CertificateStatus;
  readonly daysRemaining?: number;
  // null when the certificate carries no CNPJ or the company has none filled in yet.
  readonly matchesCompanyTaxId?: boolean | null;
};

// What a guest may do alone on the site; 0 changes turns the self-service date change off.
export type ReservationRules = {
  readonly guestRescheduleMinDays: number;
  readonly guestRescheduleMaxChanges: number;
};
