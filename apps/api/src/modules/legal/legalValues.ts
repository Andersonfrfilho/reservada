// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyProfile } from '@/modules/company/company.types';
import { resolveBookingRules, type BookingRules } from '@/shared/booking/bookingRules.schema';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { maskCnpj } from '@/shared/text/cnpj';

import { DELETION_RESPONSE_DAYS, LEGAL_PAGE_SLUG } from './legal.constant';
import type { LegalValues } from './legal.types';
import { legalTextOf, type LegalText } from './legalText';

export type LegalValuesParams = {
  readonly displayName: string;
  readonly profile: CompanyProfile | undefined;
  // Absolute address of the site, without trailing slash (public base URL + site base path).
  readonly siteUrl: string;
  readonly locale?: SiteLocale;
  // The company's booking rules for cancelling a paid reservation; absent = the product defaults.
  readonly bookingRules?: BookingRules | undefined;
};

function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  if (national.length === 11) return `(${national.slice(0, 2)}) ${national.slice(2, 7)}-${national.slice(7)}`;
  if (national.length === 10) return `(${national.slice(0, 2)}) ${national.slice(2, 6)}-${national.slice(6)}`;
  return raw.trim();
}

function formatAddress(params: { readonly profile: CompanyProfile | undefined; readonly text: LegalText }): string {
  const { profile, text } = params;
  if (!profile) return '';
  const { street, streetNumber, complement, district, city, state, postalCode } = profile.address;
  const streetPart = [street, streetNumber].filter((part) => part !== '').join(', ');
  const cityPart = [city, state].filter((part) => part !== '').join('/');
  const cep = postalCode.length === 8 ? `${text.postalCodeLabel} ${postalCode.slice(0, 5)}-${postalCode.slice(5)}` : '';
  return [streetPart, complement, district, cityPart, cep].filter((part) => part !== '').join(', ');
}

export function buildLegalValues(params: LegalValuesParams): LegalValues {
  const { displayName, profile, siteUrl } = params;
  const text = legalTextOf(params.locale ?? DEFAULT_SITE_LOCALE);
  const rules = params.bookingRules ?? resolveBookingRules(undefined);
  const legalName = profile?.legalName.trim() || displayName;
  const taxId = profile?.taxId ? maskCnpj(profile.taxId) : '';
  const address = formatAddress({ profile, text });
  const contactEmail = profile?.email.trim() ?? '';
  const contactPhone = profile?.phone ? formatPhone(profile.phone) : '';
  const city = profile?.address.city.trim() ?? '';
  const state = profile?.address.state.trim() ?? '';
  const channels = [...(contactEmail ? [text.emailSentence(contactEmail)] : []), ...(contactPhone ? [text.phoneSentence(contactPhone)] : [])];
  const channelLines = [...(contactEmail ? [text.emailLine(contactEmail)] : []), ...(contactPhone ? [text.phoneLine(contactPhone)] : [])];
  return {
    displayName, legalName, taxId, address, city, contactEmail, contactPhone,
    controllerIdentity: text.controller({ displayName, legalName, taxId, address }),
    contactChannels: channelLines.join('\n'),
    contactSentence: channels.length === 0 ? text.fallbackChannels : channels.join(text.channelJoiner),
    jurisdiction: city ? text.jurisdiction({ city, state }) : text.fallbackJurisdiction,
    siteUrl, accountUrl: `${siteUrl}/conta`,
    privacyUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.privacy}`, termsUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.terms}`, deletionUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.deletion}`,
    cancellationRules: text.cancellationRules({ minDays: rules.guestCancelMinDaysBeforeCheckIn, limitPerYear: rules.guestCancelLimitPerYear, bands: rules.cancellationBands, contact: channels.length === 0 ? text.fallbackChannels : channels.join(text.channelJoiner) }),
    deletionDays: String(DELETION_RESPONSE_DAYS),
  };
}

export function fillLegalTemplate(params: { readonly template: string; readonly values: LegalValues }): string {
  const values: Readonly<Record<string, string>> = params.values;
  return params.template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}
