// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SocialLinks } from '../../../api/types';

export type SocialKey = keyof SocialLinks;
export type UrlNetwork = Exclude<SocialKey, 'whatsapp'>;

export type SocialField = {
  readonly key: SocialKey;
  readonly label: string;
  readonly placeholder: string;
};

export const SOCIAL_FIELDS: readonly SocialField[] = [
  { key: 'instagram', label: 'Instagram', placeholder: '@usuario ou link do perfil' },
  { key: 'facebook', label: 'Facebook', placeholder: '@pagina ou link da página' },
  { key: 'tiktok', label: 'TikTok', placeholder: '@usuario ou link do perfil' },
  { key: 'youtube', label: 'YouTube', placeholder: '@canal ou link do canal' },
  { key: 'x', label: 'X', placeholder: '@usuario ou link do perfil' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'usuario ou link do perfil' },
  { key: 'google', label: 'Google', placeholder: 'link do perfil da empresa no Google (Maps ou Meu Negócio)' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: '+55 (DD) 90000-0000' },
];

// Mirrors the API allowlist (modules/tenants/shared/socialLinks.ts); a test keeps both in step.
export const SOCIAL_DOMAINS: Readonly<Record<UrlNetwork, readonly string[]>> = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
  x: ['x.com', 'twitter.com'],
  linkedin: ['linkedin.com'],
  google: ['google.com', 'google.com.br', 'g.page', 'goo.gl', 'share.google'],
};

// Google has no handle: only a pasted link is accepted.
const PROFILE_BASE: Readonly<Partial<Record<UrlNetwork, string>>> = {
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  tiktok: 'https://www.tiktok.com/@',
  youtube: 'https://www.youtube.com/@',
  x: 'https://x.com/',
  linkedin: 'https://www.linkedin.com/in/',
};

const HANDLE_PATTERN = /^@?[A-Za-z0-9._-]{1,60}$/;
const SCHEME_PATTERN = /^https?:\/\//i;
const NATIONAL_DIGITS_MAXIMUM = 11;
const NATIONAL_DIGITS_MINIMUM = 10;
const MINIMUM_AREA_CODE = 11;
const COUNTRY_CODE = '55';

export function isAllowedSocialUrl(params: { readonly network: UrlNetwork; readonly value: string }): boolean {
  let url: URL;
  try {
    url = new URL(params.value);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username !== '' || url.password !== '') return false;
  const host = url.hostname.toLowerCase();
  return SOCIAL_DOMAINS[params.network].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

// "@usuario", "usuario" and "instagram.com/usuario" become the canonical profile link; anything else is left for validation.
export function completeSocialUrl(params: { readonly network: UrlNetwork; readonly value: string }): string {
  const trimmed = params.value.trim();
  if (trimmed === '' || SCHEME_PATTERN.test(trimmed)) return trimmed;
  const profileBase = PROFILE_BASE[params.network];
  if (profileBase !== undefined && HANDLE_PATTERN.test(trimmed)) return `${profileBase}${trimmed.replace(/^@/, '')}`;
  const withScheme = `https://${trimmed}`;
  return isAllowedSocialUrl({ network: params.network, value: withScheme }) ? withScheme : trimmed;
}

export function socialUrlProblem(params: { readonly network: UrlNetwork; readonly label: string; readonly value: string }): string | undefined {
  if (params.value === '' || isAllowedSocialUrl({ network: params.network, value: params.value })) return undefined;
  return params.network === 'google' ? 'Use o link do perfil da empresa no Google (Maps ou Meu Negócio).' : `Use o link do perfil no ${params.label} ou só o @usuário.`;
}

function digitsOf(text: string): string {
  return text.replace(/\D/g, '');
}

function nationalDigitsOf(text: string): string {
  const trimmed = text.trim();
  if (/^\+5?$/.test(trimmed)) return '';
  const digits = digitsOf(text);
  const hasCountryPrefix = trimmed.startsWith('+55') || (digits.startsWith(COUNTRY_CODE) && digits.length > NATIONAL_DIGITS_MAXIMUM);
  return (hasCountryPrefix ? digits.slice(COUNTRY_CODE.length) : digits).slice(0, NATIONAL_DIGITS_MAXIMUM);
}

// Typed or pasted text becomes "+55 (DD) NNNNN-NNNN", progressively; empty stays empty so the placeholder shows.
export function maskWhatsApp(text: string): string {
  const national = nationalDigitsOf(text);
  if (national === '') return '';
  const areaCode = national.slice(0, 2);
  const rest = national.slice(2);
  const splitAt = national.length > NATIONAL_DIGITS_MINIMUM ? 5 : 4;
  const body = rest.length > splitAt ? `${rest.slice(0, splitAt)}-${rest.slice(splitAt)}` : rest;
  const areaPart = areaCode.length === 2 && national.length > 2 ? `(${areaCode}) ` : areaCode.length === 2 ? `(${areaCode})` : `(${areaCode}`;
  return `+${COUNTRY_CODE} ${areaPart}${body}`.trimEnd();
}

// Backspacing over a mask character removes the last digit instead of letting the mask put the character back.
export function editWhatsApp(params: { readonly previous: string; readonly next: string }): string {
  const previousNational = nationalDigitsOf(params.previous);
  const isDeletingMaskOnly = params.next.length < params.previous.length && nationalDigitsOf(params.next) === previousNational && previousNational !== '';
  return maskWhatsApp(isDeletingMaskOnly ? previousNational.slice(0, -1) : params.next);
}

// Stored form: 55 + DDD + number, digits only (what the API and wa.me expect).
export function whatsAppToStored(masked: string): string {
  const national = nationalDigitsOf(masked);
  return national === '' ? '' : `${COUNTRY_CODE}${national}`;
}

export function whatsAppFromStored(stored: string | undefined): string {
  return maskWhatsApp(stored === undefined ? '' : `+${digitsOf(stored)}`);
}

export function whatsAppProblem(masked: string): string | undefined {
  const national = nationalDigitsOf(masked);
  if (national === '') return undefined;
  const isLengthValid = national.length >= NATIONAL_DIGITS_MINIMUM && national.length <= NATIONAL_DIGITS_MAXIMUM;
  if (!isLengthValid) return 'Informe o DDD e o número completo.';
  if (Number(national.slice(0, 2)) < MINIMUM_AREA_CODE) return 'O DDD deve ser entre 11 e 99.';
  return undefined;
}

export function validateSocialLinks(links: SocialLinks): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of SOCIAL_FIELDS) {
    const value = links[field.key] ?? '';
    const problem = field.key === 'whatsapp'
      ? whatsAppProblem(whatsAppFromStored(value))
      : socialUrlProblem({ network: field.key, label: field.label, value });
    if (problem !== undefined) errors[field.key] = problem;
  }
  return errors;
}
