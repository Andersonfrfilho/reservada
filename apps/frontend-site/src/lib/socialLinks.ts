// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type SocialNetwork = 'instagram' | 'facebook' | 'tiktok' | 'youtube' | 'x' | 'linkedin' | 'google' | 'whatsapp';

export const SOCIAL_LABELS: Readonly<Record<SocialNetwork, string>> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X',
  linkedin: 'LinkedIn',
  google: 'Google',
  whatsapp: 'WhatsApp',
};

export const SOCIAL_ORDER: readonly SocialNetwork[] = ['instagram', 'facebook', 'youtube', 'google', 'tiktok', 'x', 'linkedin', 'whatsapp'];

export function resolveSocialUrl(network: SocialNetwork, value: string | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  if (trimmed === '') return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (network === 'whatsapp') {
    const digits = trimmed.replace(/\D/g, '');
    return digits === '' ? undefined : `https://wa.me/${digits}`;
  }
  return undefined;
}
