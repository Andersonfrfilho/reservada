// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { buildPng } from './imageFixtures';
import { clearCompanyMedia, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const pngWith = (marker: number): Uint8Array => buildPng({ width: 16, height: 16, marker });
type Photos = { hero: { id: string; url: string }[]; gallery: { id: string; url: string }[]; restaurant: { id: string; url: string }[]; common: { id: string; url: string }[] };
let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

function send(params: { readonly method: string; readonly path: string; readonly token?: string; readonly bytes?: Uint8Array; readonly json?: unknown }) {
  const headers: Record<string, string> = params.token ? { authorization: `Bearer ${params.token}` } : {};
  let body: FormData | string | undefined;
  if (params.bytes) {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(params.bytes)], { type: 'image/png' }), 'foto.png');
    body = form;
  } else if (params.json !== undefined) {
    body = JSON.stringify(params.json);
    headers['content-type'] = 'application/json';
  }
  return context.application.router.handle(new Request(`http://localhost${params.path}`, { method: params.method, headers, body }), 'ip');
}

async function photosFrom(response: Response | undefined): Promise<Photos> {
  return dataOf<Photos>(JSON.parse((await response?.text()) || '{}') as Record<string, unknown>);
}

async function listPhotos(): Promise<Photos> {
  return photosFrom(await send({ method: 'GET', path: '/v1/settings/photos', token: ownerToken }));
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await clearCompanyMedia({ context, token: ownerToken });
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-fotos@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-fotos@teste.local', password }, ip: 'login-recepcao-fotos' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('fotos da empresa (hero e galeria)', () => {
  test('começa sem fotos: o site público devolve listas vazias', async () => {
    expect(await listPhotos()).toEqual({ hero: [], gallery: [], restaurant: [], common: [] });
    const site = dataOf<{ photos: { hero: string[]; gallery: string[]; restaurant: string[]; common: string[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.photos).toEqual({ hero: [], gallery: [], restaurant: [], common: [] });
  });

  test('enviar, ordenar e remover; o site público acompanha na mesma ordem', async () => {
    for (const marker of [1, 2, 3]) expect((await send({ method: 'POST', path: '/v1/settings/photos/gallery', token: ownerToken, bytes: pngWith(marker) }))?.status).toBe(201);
    const uploaded = (await listPhotos()).gallery;
    expect(uploaded).toHaveLength(3);
    const reversed = [...uploaded].reverse().map((photo) => photo.id);
    const reordered = await photosFrom(await send({ method: 'PUT', path: '/v1/settings/photos/gallery', token: ownerToken, json: { ids: reversed } }));
    expect(reordered.gallery.map((photo) => photo.id)).toEqual(reversed);
    const site = dataOf<{ photos: { gallery: string[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.photos.gallery).toEqual(reordered.gallery.map((photo) => photo.url));
    expect((await context.application.router.handle(new Request(`http://localhost${site.photos.gallery[0]}`), 'ip'))?.status).toBe(200);

    const [removed] = reordered.gallery;
    const afterRemoval = await photosFrom(await send({ method: 'DELETE', path: `/v1/settings/photos/gallery/${removed?.id}`, token: ownerToken }));
    expect(afterRemoval.gallery).toHaveLength(2);
    expect((await context.application.router.handle(new Request(`http://localhost${removed?.url}`), 'ip'))?.status).toBe(404);
  });

  test('ordem que não é a mesma lista de fotos é recusada', async () => {
    const [first] = (await listPhotos()).gallery;
    expect((await send({ method: 'PUT', path: '/v1/settings/photos/gallery', token: ownerToken, json: { ids: [first?.id] } }))?.status).toBe(400);
    expect((await send({ method: 'PUT', path: '/v1/settings/photos/gallery', token: ownerToken, json: { ids: [crypto.randomUUID(), crypto.randomUUID()] } }))?.status).toBe(400);
  });

  test('só imagem raster: SVG e arquivo falso são recusados; foto grande demais também', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero', token: ownerToken, bytes: svg }))?.status).toBe(415);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero', token: ownerToken, bytes: new TextEncoder().encode('nao sou imagem') }))?.status).toBe(415);
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(pngWith(1));
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero', token: ownerToken, bytes: big }))?.status).toBe(400);
  });

  test('área desconhecida é 404; remover foto que não é da lista é 404', async () => {
    expect((await send({ method: 'POST', path: '/v1/settings/photos/banner', token: ownerToken, bytes: pngWith(1) }))?.status).toBe(404);
    expect((await send({ method: 'DELETE', path: `/v1/settings/photos/gallery/${crypto.randomUUID()}`, token: ownerToken }))?.status).toBe(404);
  });

  test('fotos do restaurante: enviar, aparecer no site público, mover para a galeria e sobreviver ao formulário do site', async () => {
    expect((await send({ method: 'POST', path: '/v1/settings/photos/restaurant', token: ownerToken, bytes: pngWith(201) }))?.status).toBe(201);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/restaurant', token: ownerToken, bytes: pngWith(202) }))?.status).toBe(201);
    const restaurant = (await listPhotos()).restaurant;
    expect(restaurant).toHaveLength(2);
    const site = dataOf<{ photos: { restaurant: string[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.photos.restaurant).toEqual(restaurant.map((photo) => photo.url));
    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    const { brand: _brand, heroPhotoIds: _hero, galleryPhotoIds: _gallery, restaurantPhotoIds: _restaurant, commonPhotoIds: _common, ...form } = settings;
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form })).status).toBe(200);
    expect((await listPhotos()).restaurant).toEqual(restaurant);
    const galleryBefore = (await listPhotos()).gallery.length;
    const moved = await photosFrom(await send({ method: 'POST', path: '/v1/settings/photos/restaurant/move', token: ownerToken, json: { ids: [restaurant[0]?.id], to: 'gallery' } }));
    expect(moved.restaurant).toHaveLength(1);
    expect(moved.gallery).toHaveLength(galleryBefore + 1);
  });

  test('fotos comuns: enviar, aparecer no site público, mover para a galeria e aceitar mais de 24', async () => {
    expect((await send({ method: 'POST', path: '/v1/settings/photos/common', token: ownerToken, bytes: pngWith(301) }))?.status).toBe(201);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/common', token: ownerToken, bytes: pngWith(302) }))?.status).toBe(201);
    const common = (await listPhotos()).common;
    expect(common).toHaveLength(2);
    const site = dataOf<{ photos: { common: string[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.photos.common).toEqual(common.map((photo) => photo.url));
    const galleryBefore = (await listPhotos()).gallery.length;
    const moved = await photosFrom(await send({ method: 'POST', path: '/v1/settings/photos/common/move', token: ownerToken, json: { ids: [common[0]?.id], to: 'gallery' } }));
    expect(moved.common).toHaveLength(1);
    expect(moved.gallery).toHaveLength(galleryBefore + 1);
    // The old cap of 24 is gone: the area takes more, and the public site names each photo by id so a package can pick some.
    for (let count = 0; count < 25; count += 1) {
      expect((await send({ method: 'POST', path: '/v1/settings/photos/common', token: ownerToken, bytes: pngWith(400 + count) }))?.status).toBe(201);
    }
    const all = (await listPhotos()).common;
    expect(all).toHaveLength(26);
    const publicSite = dataOf<{ photoDetails: { common: { id: string }[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(publicSite.photoDetails.common.map((detail) => detail.id)).toEqual(all.map((photo) => photo.id));
  });

  test('recepção recebe 403 e quem não entrou recebe 401', async () => {
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero', token: frontDeskToken, bytes: pngWith(1) }))?.status).toBe(403);
    expect((await send({ method: 'GET', path: '/v1/settings/photos', token: frontDeskToken }))?.status).toBe(403);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero', bytes: pngWith(1) }))?.status).toBe(401);
  });

  test('salvar o formulário do site preserva as fotos', async () => {
    const before = await listPhotos();
    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    const { brand: _brand, heroPhotoIds: _hero, galleryPhotoIds: _gallery, restaurantPhotoIds: _restaurant, commonPhotoIds: _common, ...form } = settings;
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form })).status).toBe(200);
    expect(await listPhotos()).toEqual(before);
  });

  test('envios simultâneos não se sobrescrevem: as duas fotos ficam', async () => {
    const before = (await listPhotos()).hero.length;
    const results = await Promise.all([1, 2, 3].map((marker) => send({ method: 'POST', path: '/v1/settings/photos/hero', token: ownerToken, bytes: pngWith(10 + marker) })));
    expect(results.map((response) => response?.status)).toEqual([201, 201, 201]);
    expect((await listPhotos()).hero).toHaveLength(before + 3);
  });

  test('há limite de fotos por área', async () => {
    let status = 201;
    for (let count = 0; count < 30 && status === 201; count += 1) {
      status = (await send({ method: 'POST', path: '/v1/settings/photos/hero', token: ownerToken, bytes: pngWith(100 + count) }))?.status ?? 0;
    }
    expect(status).toBe(400);
    expect((await listPhotos()).hero.length).toBe(5);
  });
});
