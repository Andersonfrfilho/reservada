// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { createStaticHandler } from '@/infra/http/staticFiles';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NOTICE_SCRIPT = 'window.avisoEmbed = true;';

type PublicSite = {
  name: string;
  tagline: string;
  cityLabel: string;
  regionLabel: string;
  socialLinks: Record<string, string>;
  metaPixelId: string;
  googleTagId: string;
  googleTagManagerId: string;
  announcement: { title: string; message: string; buttonUrl: string } | null;
  location: { latitude: number | null; longitude: number | null; routeUrl: string } | null;
};

let context: TestContext;
let ownerToken: string;
let repositoryRoot: string;

const announcement = {
  isEnabled: true, title: 'Novidade', message: 'Venha conhecer', discountText: '10% de desconto', conditions: 'Até o fim do mês',
  buttonLabel: 'Reservar', buttonUrl: 'https://pousadaexemplo.example/reservas', startsOn: '', endsOn: '',
};

function siteSettings(overrides: Record<string, unknown> = {}) {
  return {
    socialLinks: { instagram: 'https://instagram.com/pousadaexemplo', facebook: 'https://facebook.com/pousadaexemplo', whatsapp: '5500999990000' },
    metaPixelId: '1234567890123', googleTagId: 'G-ABCD1234', announcement,
    // A save keeps every key it omits, so the "never set" state is sent explicitly.
    tagline: '', cityLabel: '', regionLabel: '', googleTagManagerId: '', googleAdsId: '', googleAdsConversionLabels: {},
    restaurant: {}, stay: {}, eventSpace: {}, values: [], heroHighlights: [], ...overrides,
  };
}

async function saveSettings(body: unknown) {
  return context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body });
}

async function publicSite(): Promise<PublicSite> {
  return dataOf<PublicSite>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-site-'));
  await mkdir(join(repositoryRoot, 'apps/frontend-site/dist'), { recursive: true });
  await writeFile(join(repositoryRoot, 'apps/frontend-site/dist/aviso.js'), NOTICE_SCRIPT);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await rm(repositoryRoot, { recursive: true, force: true });
  await context.stop();
});

describe('T3.3 site: notice script, social links, Pixel and Google', () => {
  test('/aviso.js is served as JavaScript, cross-origin and without the site CSP', async () => {
    const handler = createStaticHandler({ repositoryRoot });
    const response = await handler(new Request('http://localhost/aviso.js'));
    expect(response?.status).toBe(200);
    expect(response?.headers.get('content-type')).toContain('javascript');
    expect(response?.headers.get('access-control-allow-origin')).toBe('*');
    expect(response?.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(response?.headers.get('content-security-policy')).toBeNull();
    expect(await response?.text()).toBe(NOTICE_SCRIPT);
  });

  test('the public site data carries the presentation fields, empty when never set', async () => {
    expect((await saveSettings(siteSettings())).status).toBe(200);
    expect(await publicSite()).toMatchObject({ tagline: '', cityLabel: '', regionLabel: '' });
    expect((await saveSettings(siteSettings({ tagline: 'Descanso no campo', cityLabel: 'Cidade Exemplo', regionLabel: 'Serra Exemplo' }))).status).toBe(200);
    expect(await publicSite()).toMatchObject({ tagline: 'Descanso no campo', cityLabel: 'Cidade Exemplo', regionLabel: 'Serra Exemplo' });
    expect((await saveSettings(siteSettings({ tagline: 'x'.repeat(161) }))).status).toBe(400);
  });

  test('company blocks (restaurant, values, stay, event hours) come out empty when never filled and round-trip when saved', async () => {
    expect((await saveSettings(siteSettings())).status).toBe(200);
    expect(await publicSite()).toMatchObject({
      restaurant: { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false },
      values: [], heroHighlights: [], stay: { checkIn: '', checkOut: '', breakfast: '' }, eventSpace: { hours: '' },
    });
    const filled = {
      restaurant: { title: 'Cozinha', headline: 'Sabores', summary: 'Resumo', hours: ['Almoço 12h'], highlights: ['Forno'], amenities: ['Varanda'], openToVisitors: true },
      values: [{ icon: 'leaf', title: 'Natureza', text: 'Cuidado com o lugar' }, { title: 'Gente', text: 'Equipe local' }],
      heroHighlights: [{ icon: 'sun', label: 'Piscina' }, { label: 'Lareira' }],
      stay: { checkIn: '15h', checkOut: '12h', breakfast: 'Café incluso' }, eventSpace: { hours: 'Salão até as 22h' },
    };
    expect((await saveSettings(siteSettings(filled))).status).toBe(200);
    expect(await publicSite()).toMatchObject(filled);
    expect((await saveSettings(siteSettings({ values: [{ title: '', text: 'sem título' }] }))).status).toBe(400);
    expect((await saveSettings(siteSettings({ heroHighlights: Array.from({ length: 7 }, (_, index) => ({ label: `x${index}` })) }))).status).toBe(400);
    expect((await saveSettings(siteSettings({ restaurant: { hours: Array.from({ length: 7 }, () => 'x') } }))).status).toBe(400);
  });

  test('the public site data carries social links, Pixel, Google tag and the open notice, with CORS and a short cache', async () => {
    expect((await saveSettings(siteSettings())).status).toBe(200);
    const response = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    const site = dataOf<PublicSite>(response.body);
    expect(site.socialLinks).toMatchObject({ instagram: 'https://instagram.com/pousadaexemplo', whatsapp: '5500999990000' });
    expect(site).toMatchObject({ metaPixelId: '1234567890123', googleTagId: 'G-ABCD1234' });
    expect(site.announcement).toMatchObject({ title: 'Novidade', buttonUrl: 'https://pousadaexemplo.example/reservas' });
  });

  test('the GTM container is accepted in upper case, exposed publicly and can be cleared', async () => {
    expect((await saveSettings(siteSettings({ googleTagId: '', googleTagManagerId: ' gtm-abc1234 ' }))).status).toBe(200);
    expect(await publicSite()).toMatchObject({ googleTagId: '', googleTagManagerId: 'GTM-ABC1234' });
    expect((await saveSettings(siteSettings())).status).toBe(200);
    expect(await publicSite()).toMatchObject({ googleTagId: 'G-ABCD1234', googleTagManagerId: '' });
  });

  test('the Google Ads ID and per-event conversion labels are validated and exposed publicly', async () => {
    const labels = { whatsapp_click: 'AbC-123_xyz', order_sent: '' };
    expect((await saveSettings(siteSettings({ googleAdsId: ' aw-1234567890 ', googleAdsConversionLabels: labels }))).status).toBe(200);
    expect(await publicSite()).toMatchObject({ googleAdsId: 'AW-1234567890', googleAdsConversionLabels: labels });
    for (const invalid of [{ googleAdsId: 'AW-' }, { googleAdsId: 'G-ABCD1234' }, { googleAdsConversionLabels: { unknown_event: 'AbC-123_xyz' } }, { googleAdsConversionLabels: { whatsapp_click: '<b>' } }]) {
      expect((await saveSettings(siteSettings(invalid))).status).toBe(400);
    }
    expect((await saveSettings(siteSettings())).status).toBe(200);
    expect(await publicSite()).toMatchObject({ googleAdsId: '', googleAdsConversionLabels: {} });
  });

  test('a disabled notice, one that has not started and one that has ended do not reach the public', async () => {
    await saveSettings(siteSettings({ announcement: { ...announcement, isEnabled: false } }));
    expect((await publicSite()).announcement).toBeNull();
    await saveSettings(siteSettings({ announcement: { ...announcement, startsOn: '2999-01-01' } }));
    expect((await publicSite()).announcement).toBeNull();
    await saveSettings(siteSettings({ announcement: { ...announcement, endsOn: '2000-01-01' } }));
    expect((await publicSite()).announcement).toBeNull();
  });

  test('invalid Pixel, Google tag and links are refused and the saved settings stay', async () => {
    await saveSettings(siteSettings());
    expect((await saveSettings(siteSettings({ metaPixelId: 'abc' }))).status).toBe(400);
    expect((await saveSettings(siteSettings({ googleTagId: '<script>' }))).status).toBe(400);
    for (const invalid of [{ googleTagId: 'GTM-ABCD123' }, { googleTagId: 'AW-1234567' }, { googleTagManagerId: 'G-ABCD1234' }, { googleTagManagerId: 'GTM-' }, { googleTagManagerId: 'GTM-<b>' }]) {
      expect((await saveSettings(siteSettings(invalid))).status).toBe(400);
    }
    expect((await saveSettings(siteSettings({ socialLinks: { instagram: 'javascript:alert(1)' } }))).status).toBe(400);
    expect((await saveSettings(siteSettings({ announcement: { ...announcement, buttonUrl: 'javascript:alert(1)' } }))).status).toBe(400);
    expect(await publicSite()).toMatchObject({ metaPixelId: '1234567890123', googleTagId: 'G-ABCD1234' });
  });
});

describe('T3.3 site: reservation form', () => {
  const base = { kind: 'event', guestName: 'Paulo Reis', guestPhone: '(00) 97777-0001', guestEmail: 'paulo@teste.local', guestCpf: buildValidCpf(610), checkIn: '2032-04-10', checkOut: null, guests: 60, notes: '' };

  test('an event request without check-out is recorded as pending with the phone normalized', async () => {
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'form-1', body: { ...base, acceptsPrivacy: true } });
    expect(created.status).toBe(201);
    expect(dataOf<{ code: string; status: string }>(created.body)).toMatchObject({ status: 'pending' });
    const listed = dataOf<{ kind: string; guestPhone: string; checkOut: string | null }[]>((await context.request({ method: 'GET', path: '/v1/reservations?channel=site', token: ownerToken })).body);
    expect(listed.find((item) => item.guestPhone === '5500977770001')).toMatchObject({ kind: 'event', checkOut: null });
  });

  test('a past date and a missing CPF are refused with 400 and nothing is stored', async () => {
    const before = dataOf<unknown[]>((await context.request({ method: 'GET', path: '/v1/reservations?channel=site', token: ownerToken })).body).length;
    const past = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'form-2', body: { ...base, checkIn: '2020-01-01', acceptsPrivacy: true } });
    expect(past.status).toBe(400);
    const noCpf = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'form-3', body: { ...base, guestCpf: undefined, acceptsPrivacy: true } });
    expect(noCpf.status).toBe(400);
    const after = dataOf<unknown[]>((await context.request({ method: 'GET', path: '/v1/reservations?channel=site', token: ownerToken })).body).length;
    expect(after).toBe(before);
  });
});

describe('site location: where "Como chegar" points', () => {
  const dirUrl = (latitude: number, longitude: number) => `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
  const withLocation = (location: unknown) => siteSettings({ location });

  test('without a configured location the public site exposes none', async () => {
    expect((await saveSettings(siteSettings())).status).toBe(200);
    expect((await publicSite()).location).toBeNull();
  });

  test('latitude and longitude become a route link, exposing only what the site needs', async () => {
    expect((await saveSettings(withLocation({ latitude: -10.5, longitude: -50.5 }))).status).toBe(200);
    const location = (await publicSite()).location;
    expect(location).toEqual({ latitude: -10.5, longitude: -50.5, routeUrl: dirUrl(-10.5, -50.5) });
  });

  test('a long Google Maps link has its coordinates read (?q=, /@ and !3d!4d forms)', async () => {
    const links = [
      'https://www.google.com/maps?q=-10.0000,-50.0000',
      'https://www.google.com/maps/place/Exemplo/@-10.0000,-50.0000,17z/data=!3m1',
      'https://www.google.com/maps/place/Exemplo/data=!3d-10.0000!4d-50.0000',
    ];
    for (const mapsUrl of links) {
      expect((await saveSettings(withLocation({ mapsUrl }))).status).toBe(200);
      expect((await publicSite()).location).toEqual({ latitude: -10, longitude: -50, routeUrl: dirUrl(-10, -50) });
    }
  });

  test('a short link is kept as the route link, with no coordinates', async () => {
    expect((await saveSettings(withLocation({ mapsUrl: 'https://maps.app.goo.gl/AbCdEf123' }))).status).toBe(200);
    expect((await publicSite()).location).toEqual({ latitude: null, longitude: null, routeUrl: 'https://maps.app.goo.gl/AbCdEf123' });
  });

  test('out of range coordinates, a lone coordinate and foreign or unsafe links are refused with 400', async () => {
    const refused = [
      { latitude: 91, longitude: 0 }, { latitude: 0, longitude: -181 }, { latitude: 10, longitude: null },
      { mapsUrl: 'https://evil.example/maps?q=-20,-47' }, { mapsUrl: 'https://www.google.com.evil.example/maps' },
      { mapsUrl: 'http://www.google.com/maps?q=-20,-47' }, { mapsUrl: 'javascript:alert(1)' },
      { mapsUrl: 'https://user:pass@www.google.com/maps' }, { mapsUrl: 'https://www.google.com/search?q=-20,-47' },
      { mapsUrl: 'https://www.google.com/maps?q=-95.0,-50.5' },
    ];
    for (const location of refused) expect([location, (await saveSettings(withLocation(location))).status]).toEqual([location, 400]);
    expect((await publicSite()).location?.routeUrl).toBe('https://maps.app.goo.gl/AbCdEf123');
  });

  test('clearing the fields removes the location, and front desk cannot change it', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Lia', email: 'lia@teste.local', password: 'lia-123456', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'lia@teste.local', password: 'lia-123456' }, ip: 'lia-location' });
    const frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
    const denied = await context.request({ method: 'PUT', path: '/v1/settings/site', token: frontDeskToken, body: withLocation({ latitude: 1, longitude: 1 }) });
    expect([401, 403]).toContain(denied.status);
    expect((await publicSite()).location?.routeUrl).toBe('https://maps.app.goo.gl/AbCdEf123');
    expect((await saveSettings(withLocation({ mapsUrl: '', latitude: null, longitude: null }))).status).toBe(200);
    expect((await publicSite()).location).toBeNull();
  });
});
