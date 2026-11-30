// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import {
  completeSocialUrl, editWhatsApp, maskWhatsApp, SOCIAL_DOMAINS as PANEL_DOMAINS, validateSocialLinks, whatsAppFromStored, whatsAppToStored,
} from '../../../frontend-panel/src/pages/site/social/socialNetworks';
import { SOCIAL_DOMAINS, SOCIAL_NETWORKS, socialLinksSchema, isAllowedSocialUrl } from '@/modules/tenants/shared/socialLinks';

describe('API: social links schema', () => {
  test('accepts the profile link on each network and turns empty into undefined', () => {
    const parsed = socialLinksSchema.parse({
      instagram: 'https://www.instagram.com/pousadaexemplo/', facebook: 'https://m.facebook.com/exemplo', tiktok: 'https://www.tiktok.com/@exemplo',
      youtube: 'https://youtu.be/abc', x: 'https://x.com/exemplo', linkedin: 'https://br.linkedin.com/in/exemplo', google: 'https://maps.app.goo.gl/abc123', whatsapp: '5511987654321',
    });
    expect(parsed.x).toBe('https://x.com/exemplo');
    expect(socialLinksSchema.parse({ instagram: '', whatsapp: '' })).toEqual({ instagram: undefined, whatsapp: undefined });
  });

  test('refuses another host, look-alike hosts, userinfo tricks and non-http schemes', () => {
    for (const value of ['https://evil.example/exemplo', 'https://instagram.com.evil.example/x', 'https://notinstagram.com/x', 'https://instagram.com@evil.example/x', 'javascript:alert(1)', 'ftp://instagram.com/x']) {
      expect(socialLinksSchema.safeParse({ instagram: value }).success).toBe(false);
    }
    expect(socialLinksSchema.safeParse({ x: 'https://instagram.com/exemplo' }).success).toBe(false);
    for (const value of ['https://google.com.evil.example/x', 'https://notgoogle.com/x', 'https://goo.gl.evil.example/x']) expect(socialLinksSchema.safeParse({ google: value }).success).toBe(false);
    expect(socialLinksSchema.safeParse({ google: 'https://www.google.com/maps/place/Exemplo' }).success).toBe(true);
    for (const value of ['https://www.google.com/maps/place/Exemplo', 'https://g.page/exemplo', 'https://business.google.com/n/123/profile', 'https://maps.app.goo.gl/abc123']) expect(socialLinksSchema.safeParse({ google: value }).success).toBe(true);
    expect(socialLinksSchema.safeParse({ facebook: 'https://www.facebook.com/share/abc123/', youtube: 'https://www.youtube.com/@exemplo' }).success).toBe(true);
  });

  test('WhatsApp is 12 or 13 digits and nothing else', () => {
    for (const value of ['551198765432', '5511987654321', '5500999990000']) expect(socialLinksSchema.safeParse({ whatsapp: value }).success).toBe(true);
    for (const value of ['5511', '55119876543210', '+55 (11) 98765-4321', 'https://wa.me/5511987654321']) expect(socialLinksSchema.safeParse({ whatsapp: value }).success).toBe(false);
  });

  test('the panel allowlist is the API allowlist', () => {
    expect(Object.keys(PANEL_DOMAINS).sort()).toEqual([...SOCIAL_NETWORKS].sort());
    for (const network of SOCIAL_NETWORKS) {
      expect(SOCIAL_DOMAINS[network]).toEqual(PANEL_DOMAINS[network]);
      expect(isAllowedSocialUrl({ network, value: `https://${SOCIAL_DOMAINS[network].at(0) ?? ''}/x` })).toBe(true);
    }
  });
});

describe('Panel: social completion and validation', () => {
  test('completes @usuario, usuario and host-only links to the canonical profile link', () => {
    expect(completeSocialUrl({ network: 'instagram', value: '@pousadaexemplo' })).toBe('https://www.instagram.com/pousadaexemplo');
    expect(completeSocialUrl({ network: 'tiktok', value: 'exemplo' })).toBe('https://www.tiktok.com/@exemplo');
    expect(completeSocialUrl({ network: 'x', value: '@exemplo' })).toBe('https://x.com/exemplo');
    expect(completeSocialUrl({ network: 'linkedin', value: 'maria-silva' })).toBe('https://www.linkedin.com/in/maria-silva');
    expect(completeSocialUrl({ network: 'youtube', value: 'youtube.com/@canal' })).toBe('https://youtube.com/@canal');
    expect(completeSocialUrl({ network: 'facebook', value: ' https://facebook.com/exemplo ' })).toBe('https://facebook.com/exemplo');
    expect(completeSocialUrl({ network: 'instagram', value: '' })).toBe('');
  });

  test('a link on the wrong network is kept and flagged', () => {
    const links = { instagram: completeSocialUrl({ network: 'instagram', value: 'facebook.com/exemplo' }), x: 'https://x.com/ok' };
    const errors = validateSocialLinks(links);
    expect(Object.keys(errors)).toEqual(['instagram']);
  });

  test('WhatsApp mask grows with the digits and keeps the 55 apart', () => {
    expect(maskWhatsApp('')).toBe('');
    expect(maskWhatsApp('1')).toBe('+55 (1');
    expect(maskWhatsApp('11')).toBe('+55 (11)');
    expect(maskWhatsApp('1198')).toBe('+55 (11) 98');
    expect(maskWhatsApp('11987654321')).toBe('+55 (11) 98765-4321');
    expect(maskWhatsApp('1187654321')).toBe('+55 (11) 8765-4321');
    expect(maskWhatsApp('5511987654321')).toBe('+55 (11) 98765-4321');
    expect(maskWhatsApp('+55 (55) 98765-4321')).toBe('+55 (55) 98765-4321');
    expect(whatsAppToStored('+55 (11) 98765-4321')).toBe('5511987654321');
    expect(whatsAppFromStored('5511987654321')).toBe('+55 (11) 98765-4321');
  });

  test('backspace over a mask character removes the last digit', () => {
    expect(editWhatsApp({ previous: '+55 (11) 9', next: '+55 (11) ' })).toBe('+55 (11)');
    expect(editWhatsApp({ previous: '+55 (11)', next: '+55 (11' })).toBe('+55 (1');
  });

  test('WhatsApp needs a complete number and a DDD from 11 to 99', () => {
    expect(validateSocialLinks({ whatsapp: '5511987654321' })).toEqual({});
    expect(validateSocialLinks({ whatsapp: '551187654321' })).toEqual({});
    expect(validateSocialLinks({ whatsapp: '55119876' }).whatsapp).toBeDefined();
    expect(validateSocialLinks({ whatsapp: '5500987654321' }).whatsapp).toBeDefined();
    expect(validateSocialLinks({})).toEqual({});
  });
});
