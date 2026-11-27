// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyProfile } from '@/modules/company/company.types';
import { maskCnpj } from '@/shared/text/cnpj';

import { DELETION_RESPONSE_DAYS, LEGAL_PAGE_SLUG } from './legal.constant';
import type { LegalValues } from './legal.types';

export type LegalValuesParams = {
  readonly displayName: string;
  readonly profile: CompanyProfile | undefined;
  // Absolute address of the site, without trailing slash (public base URL + site base path).
  readonly siteUrl: string;
};

const FALLBACK_CHANNELS = 'pelos canais de contato publicados neste site';

function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  if (national.length === 11) return `(${national.slice(0, 2)}) ${national.slice(2, 7)}-${national.slice(7)}`;
  if (national.length === 10) return `(${national.slice(0, 2)}) ${national.slice(2, 6)}-${national.slice(6)}`;
  return raw.trim();
}

function formatAddress(profile: CompanyProfile | undefined): string {
  if (!profile) return '';
  const { street, streetNumber, complement, district, city, state, postalCode } = profile.address;
  const streetPart = [street, streetNumber].filter((part) => part !== '').join(', ');
  const cityPart = [city, state].filter((part) => part !== '').join('/');
  const cep = postalCode.length === 8 ? `CEP ${postalCode.slice(0, 5)}-${postalCode.slice(5)}` : '';
  return [streetPart, complement, district, cityPart, cep].filter((part) => part !== '').join(', ');
}

function describeController(params: { readonly displayName: string; readonly legalName: string; readonly taxId: string; readonly address: string }): string {
  const named = params.legalName === params.displayName ? `**${params.legalName}**` : `**${params.legalName}** (nome fantasia ${params.displayName})`;
  const parts = [named, ...(params.taxId ? [`inscrita no CNPJ ${params.taxId}`] : []), ...(params.address ? [`com sede em ${params.address}`] : [])];
  return `${parts.join(', ')}, é a responsável (controladora) pelo tratamento dos dados pessoais descritos nesta página.`;
}

export function buildLegalValues(params: LegalValuesParams): LegalValues {
  const { displayName, profile, siteUrl } = params;
  const legalName = profile?.legalName.trim() || displayName;
  const taxId = profile?.taxId ? maskCnpj(profile.taxId) : '';
  const address = formatAddress(profile);
  const contactEmail = profile?.email.trim() ?? '';
  const contactPhone = profile?.phone ? formatPhone(profile.phone) : '';
  const city = profile?.address.city.trim() ?? '';
  const state = profile?.address.state.trim() ?? '';
  const channels = [...(contactEmail ? [`pelo e-mail **${contactEmail}**`] : []), ...(contactPhone ? [`pelo WhatsApp ou telefone **${contactPhone}**`] : [])];
  const channelLines = [...(contactEmail ? [`- E-mail: ${contactEmail}`] : []), ...(contactPhone ? [`- WhatsApp ou telefone: ${contactPhone}`] : [])];
  return {
    displayName, legalName, taxId, address, city, contactEmail, contactPhone,
    controllerIdentity: describeController({ displayName, legalName, taxId, address }),
    contactChannels: channelLines.join('\n'),
    contactSentence: channels.length === 0 ? FALLBACK_CHANNELS : channels.join(' ou '),
    jurisdiction: city ? `foro da comarca de ${city}${state ? `/${state}` : ''}` : 'foro do domicílio do consumidor',
    siteUrl, accountUrl: `${siteUrl}/conta`,
    privacyUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.privacy}`, termsUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.terms}`, deletionUrl: `${siteUrl}/${LEGAL_PAGE_SLUG.deletion}`,
    deletionDays: String(DELETION_RESPONSE_DAYS),
  };
}

export function fillLegalTemplate(params: { readonly template: string; readonly values: LegalValues }): string {
  const values: Readonly<Record<string, string>> = params.values;
  return params.template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}
