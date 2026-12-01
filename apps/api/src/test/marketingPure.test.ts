// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { describe, expect, test } from 'bun:test';

import { ATTRIBUTION_CODE_ALPHABET, ATTRIBUTION_CODE_LENGTH } from '@/modules/marketing/marketing.constant';
import { extractAttributionCode, generateAttributionCode, normalizeAttributionCode } from '@/modules/marketing/attributionCode';
import { buildMetaServerEvent, createFetchMetaConversionsClient, hashEmail, hashPhone, MetaConversionsError } from '@/modules/marketing/metaConversions';
import { buildOriginLabel } from '@/modules/marketing/originLabel';
import { readReferral } from '@/modules/marketing/whatsappAttribution';
import { MARKETING_EVENT } from '@/modules/tenants/shared/marketingEvents.constant';

const sha = (value: string): string => createHash('sha256').update(value).digest('hex');

describe('hashing for Meta', () => {
  test('the e-mail is lower-cased and trimmed before the SHA-256', () => {
    expect(hashEmail('  Maria@Exemplo.TEST ')).toBe(sha('maria@exemplo.test'));
    expect(hashEmail('   ')).toBeUndefined();
    expect(hashEmail(null)).toBeUndefined();
  });

  test('the phone is digits with the country code, adding 55 to a local Brazilian number', () => {
    expect(hashPhone('(00) 97777-0001')).toBe(sha('5500977770001'));
    expect(hashPhone('+55 00 97777-0001')).toBe(sha('5500977770001'));
    expect(hashPhone('5500977770001')).toBe(sha('5500977770001'));
    expect(hashPhone('abc')).toBeUndefined();
  });
});

describe('server event payload', () => {
  const base = { eventId: 'evt-12345678', eventName: MARKETING_EVENT.RESERVATION_REQUEST_SENT, eventTime: new Date('2032-01-02T03:04:05Z'), sourceUrl: 'https://exemplo.test/' };

  test('has the shape Meta expects and only hashed contact data', () => {
    const event = buildMetaServerEvent({ ...base, email: 'Maria@Exemplo.test', phone: '(00) 97777-0001', browserId: 'fb.1.1.2', clickId: 'fb.1.1.3' });
    expect(event).toEqual({
      event_name: 'Lead', event_time: 1_956_625_445, event_id: 'evt-12345678', action_source: 'website', event_source_url: 'https://exemplo.test/',
      user_data: { em: [sha('maria@exemplo.test')], ph: [sha('5500977770001')], fbp: 'fb.1.1.2', fbc: 'fb.1.1.3' }, custom_data: { content_category: 'reservation' },
    });
    expect(JSON.stringify(event)).not.toContain('Maria');
    expect(JSON.stringify(event)).not.toContain('97777');
  });

  test('missing contact data and cookies are simply left out, and an order has its own category', () => {
    const event = buildMetaServerEvent({ ...base, eventName: MARKETING_EVENT.ORDER_SENT, email: null, phone: null });
    expect(event.user_data).toEqual({});
    expect(event.custom_data).toEqual({ content_category: 'order' });
  });
});

describe('Conversions API client', () => {
  const event = buildMetaServerEvent({ eventId: 'evt-12345678', eventName: MARKETING_EVENT.ORDER_SENT, eventTime: new Date(), sourceUrl: 'https://exemplo.test/', email: 'a@b.test' });

  test('posts to the pixel events endpoint with the token in the body, never in the URL', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const client = createFetchMetaConversionsClient({ apiVersion: 'v21.0', fetchFunction: (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> }); return new Response('{}', { status: 200 }); }) as unknown as typeof fetch });
    await client.send({ pixelId: '1234567890', accessToken: 'secret-token', testEventCode: 'TEST1', event });
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v21.0/1234567890/events');
    expect(calls[0]?.url).not.toContain('secret-token');
    expect(calls[0]?.body).toMatchObject({ access_token: 'secret-token', test_event_code: 'TEST1', data: [{ event_id: 'evt-12345678' }] });
  });

  test('retries network failures, 429 and 5xx; gives up on other refusals; the error never carries the token', async () => {
    const answer = (status: number) => createFetchMetaConversionsClient({ apiVersion: 'v21.0', fetchFunction: (async () => new Response('{"error":"secret-token"}', { status })) as unknown as typeof fetch });
    const failure = async (status: number): Promise<MetaConversionsError> => (await answer(status).send({ pixelId: '1', accessToken: 'secret-token', event }).catch((error: unknown) => error)) as MetaConversionsError;
    for (const status of [429, 500, 503]) expect((await failure(status)).isTemporary).toBe(true);
    for (const status of [400, 401, 403]) expect((await failure(status)).isTemporary).toBe(false);
    const network = createFetchMetaConversionsClient({ apiVersion: 'v21.0', fetchFunction: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch });
    const error = (await network.send({ pixelId: '1', accessToken: 'secret-token', event }).catch((caught: unknown) => caught)) as MetaConversionsError;
    expect(error.isTemporary).toBe(true);
    expect(error.message).not.toContain('secret-token');
  });
});

describe('attribution code', () => {
  test('is six letters from the unambiguous alphabet', () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateAttributionCode();
      expect(code).toHaveLength(ATTRIBUTION_CODE_LENGTH);
      expect([...code].every((letter) => ATTRIBUTION_CODE_ALPHABET.includes(letter))).toBe(true);
    }
    expect(ATTRIBUTION_CODE_ALPHABET).not.toMatch(/[ILO01]/);
  });

  test('is read back from the greeting in every site language, ignoring case and edits around it', () => {
    for (const text of ['Olá! (cód. ab23cd)', 'Hello! (code AB23CD)', '¡Hola! (cód. AB23CD)', '你好！（代码 AB23CD）', 'quero reservar (Cód AB23CD) obrigado']) {
      expect(extractAttributionCode(text)).toBe('AB23CD');
    }
    expect(extractAttributionCode('Olá, quero reservar')).toBeUndefined();
    expect(extractAttributionCode('Olá (cód. AB1OCD)')).toBeUndefined();
    expect(normalizeAttributionCode(' ab23cd ')).toBe('AB23CD');
    expect(normalizeAttributionCode('AB12C')).toBeUndefined();
  });
});

describe('origin label', () => {
  const empty = { id: 'x', tenantId: 't', code: 'AB23CD', kind: 'site', utmSource: null, utmMedium: null, utmCampaign: null, utmTerm: null, utmContent: null, gclid: null, gbraid: null, wbraid: null, fbclid: null, landingPath: null, ctwaClid: null, referralSourceId: null, referralSourceType: null, referralSourceUrl: null, referralHeadline: null, createdAt: new Date() };

  test('shows the campaign tags, or the ad platform the click id belongs to', () => {
    expect(buildOriginLabel({ ...empty, utmSource: 'instagram', utmCampaign: 'verao' }).label).toBe('instagram · verao');
    expect(buildOriginLabel({ ...empty, utmSource: 'newsletter' }).label).toBe('newsletter');
    expect(buildOriginLabel({ ...empty, gclid: 'Cj0K' })).toMatchObject({ label: 'Google Ads', source: 'google' });
    expect(buildOriginLabel({ ...empty, fbclid: 'AAA' })).toMatchObject({ label: 'Anúncio Meta', source: 'meta' });
    expect(buildOriginLabel({ ...empty, kind: 'meta_ctwa', referralHeadline: 'Fim de semana' })).toMatchObject({ label: 'Anúncio Meta', medium: 'click_to_whatsapp', campaign: 'Fim de semana' });
  });
});

describe('click-to-WhatsApp referral', () => {
  test('is read structurally from a message the installed contracts would have stripped it from', () => {
    const message = { id: 'wamid.1', from: '5500977770301', type: 'text', text: { body: 'Oi' }, referral: { source_type: 'ad', source_id: '120200', source_url: 'https://fb.me/x', headline: 'Fim de semana', ctwa_clid: 'AfX9', ignored: { nested: true }, body: 7 } };
    expect(readReferral(message)).toEqual({ source_type: 'ad', source_id: '120200', source_url: 'https://fb.me/x', headline: 'Fim de semana', ctwa_clid: 'AfX9' });
  });

  test('a message without a usable referral gives nothing', () => {
    expect(readReferral({ text: { body: 'Oi' } })).toBeUndefined();
    expect(readReferral({ referral: 'ad' })).toBeUndefined();
    expect(readReferral({ referral: { unknown: 'x' } })).toBeUndefined();
    expect(readReferral(null)).toBeUndefined();
  });
});

describe('referral field lengths', () => {
  test('every field is cut to its column length', () => {
    const referral = readReferral({ referral: { headline: 'h'.repeat(300), source_url: 'u'.repeat(900), source_id: 'i'.repeat(150), source_type: 't'.repeat(90), ctwa_clid: 'c'.repeat(400) } });
    expect(referral?.headline).toHaveLength(200);
    expect(referral?.source_url).toHaveLength(500);
    expect(referral?.source_id).toHaveLength(100);
    expect(referral?.source_type).toHaveLength(40);
    expect(referral?.ctwa_clid).toHaveLength(300);
  });
});
