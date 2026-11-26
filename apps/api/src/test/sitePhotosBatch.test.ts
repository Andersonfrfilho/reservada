// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { buildPng } from './imageFixtures';
import { clearCompanyMedia, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

type Photos = { hero: { id: string; url: string }[]; gallery: { id: string; url: string }[] };
let context: TestContext;
let ownerToken: string;

function send(params: { readonly method: string; readonly path: string; readonly bytes?: Uint8Array; readonly json?: unknown }) {
  const headers: Record<string, string> = { authorization: `Bearer ${ownerToken}` };
  let body: FormData | string | undefined;
  if (params.bytes) {
    body = new FormData();
    body.append('file', new Blob([Buffer.from(params.bytes)], { type: 'image/png' }), 'foto.png');
  } else if (params.json !== undefined) {
    body = JSON.stringify(params.json);
    headers['content-type'] = 'application/json';
  }
  return context.application.router.handle(new Request(`http://localhost${params.path}`, { method: params.method, headers, body }), 'ip');
}

async function photosFrom(response: Response | undefined): Promise<Photos> {
  return dataOf<Photos>(JSON.parse((await response?.text()) || '{}') as Record<string, unknown>);
}

async function upload(kind: 'hero' | 'gallery', count: number): Promise<Photos> {
  let last: Photos = { hero: [], gallery: [] };
  for (let marker = 1; marker <= count; marker += 1) {
    const response = await send({ method: 'POST', path: `/v1/settings/photos/${kind}`, bytes: buildPng({ width: 16, height: 16, marker: marker + (kind === 'hero' ? 100 : 0) }) });
    expect(response?.status).toBe(201);
    last = await photosFrom(response);
  }
  return last;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await clearCompanyMedia({ context, token: ownerToken });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await clearCompanyMedia({ context, token: ownerToken });
  await context.stop();
});

describe('fotos em lote: mover entre áreas e remover várias', () => {
  test('mover leva as fotos marcadas ao fim da outra área, na mesma ordem, e a mídia continua servida', async () => {
    const before = await upload('gallery', 3);
    await upload('hero', 1);
    const [first, second, third] = before.gallery;
    const moved = await photosFrom(await send({ method: 'POST', path: '/v1/settings/photos/gallery/move', json: { ids: [third?.id, first?.id], to: 'hero' } }));
    expect(moved.gallery.map((photo) => photo.id)).toEqual([second?.id ?? '']);
    expect(moved.hero.map((photo) => photo.id).slice(1)).toEqual([first?.id ?? '', third?.id ?? '']);
    expect((await context.application.router.handle(new Request(`http://localhost${first?.url}`), 'ip'))?.status).toBe(200);
  });

  test('mover recusa a mesma área, foto de outra área, lista vazia e passar do limite da área de destino', async () => {
    const current = await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos' }));
    const [heroPhoto] = current.hero;
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero/move', json: { ids: [heroPhoto?.id], to: 'hero' } }))?.status).toBe(400);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/gallery/move', json: { ids: [heroPhoto?.id], to: 'hero' } }))?.status).toBe(404);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/gallery/move', json: { ids: [], to: 'hero' } }))?.status).toBe(400);
    await upload('hero', 5 - current.hero.length + 1 > 0 ? 5 - current.hero.length : 0);
    const [galleryPhoto] = (await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos' }))).gallery;
    expect((await send({ method: 'POST', path: '/v1/settings/photos/gallery/move', json: { ids: [galleryPhoto?.id], to: 'hero' } }))?.status).toBe(400);
  });

  test('remover várias de uma vez apaga as fotos e as mídias; foto que não é da área não apaga nada', async () => {
    const current = await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos' }));
    const [stranger] = current.gallery;
    const heroIds = current.hero.slice(0, 2).map((photo) => photo.id);
    expect((await send({ method: 'POST', path: '/v1/settings/photos/hero/remove', json: { ids: [...heroIds, stranger?.id] } }))?.status).toBe(404);
    expect((await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos' }))).hero).toHaveLength(current.hero.length);
    const after = await photosFrom(await send({ method: 'POST', path: '/v1/settings/photos/hero/remove', json: { ids: heroIds } }));
    expect(after.hero).toHaveLength(current.hero.length - 2);
    for (const photo of current.hero.slice(0, 2)) expect((await context.application.router.handle(new Request(`http://localhost${photo.url}`), 'ip'))?.status).toBe(404);
  });
});
