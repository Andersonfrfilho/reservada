// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

export const SOCIAL_NETWORKS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x', 'linkedin', 'google'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

// A profile link is accepted only on the network's own domains (subdomains included).
export const SOCIAL_DOMAINS: Readonly<Record<SocialNetwork, readonly string[]>> = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
  x: ['x.com', 'twitter.com'],
  linkedin: ['linkedin.com'],
  // The company's Google Business / Maps profile (short links included).
  google: ['google.com', 'google.com.br', 'g.page', 'goo.gl', 'share.google'],
};

export const WHATSAPP_DIGITS_PATTERN = /^\d{12,13}$/;
const MAXIMUM_URL_LENGTH = 300;

export function isAllowedSocialUrl(params: { readonly network: SocialNetwork; readonly value: string }): boolean {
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

function profileUrl(network: SocialNetwork): z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string | undefined, string>>> {
  const label = SOCIAL_DOMAINS[network][0];
  return z.string().trim().max(MAXIMUM_URL_LENGTH)
    .refine((value) => value === '' || isAllowedSocialUrl({ network, value }), `Use o link do perfil em ${label}`)
    .transform((value) => value || undefined).optional();
}

export const socialLinksSchema = z.object({
  instagram: profileUrl('instagram'),
  facebook: profileUrl('facebook'),
  tiktok: profileUrl('tiktok'),
  youtube: profileUrl('youtube'),
  x: profileUrl('x'),
  linkedin: profileUrl('linkedin'),
  google: profileUrl('google'),
  whatsapp: z.string().trim().refine((value) => value === '' || WHATSAPP_DIGITS_PATTERN.test(value), 'Use o número com 55, DDD e telefone, só dígitos')
    .transform((value) => value || undefined).optional(),
});
