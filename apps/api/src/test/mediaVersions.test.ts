// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { buildPng } from './imageFixtures';
import { clearCompanyMedia, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const png = (marker: number): Uint8Array => buildPng({ width: 16, height: 16, marker });
type Photo = {
  id: string; url: string; originalUrl: string; altText: string; focalPoint: { x: number; y: number };
  versionCount: number; isEdited: boolean; edit: Record<string, unknown> | null;
};
type Photos = { hero: Photo[]; gallery: Photo[] };
let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

const editOf = (overrides: Record<string, unknown> = {}): string => JSON.stringify({
  version: 1, sourceSize: { width: 16, height: 16 }, rotation: 90, isFlippedHorizontally: true, isFlippedVertically: false,
  crop: { x: 0, y: 0.1, width: 1, height: 0.5 }, presetId: 'cover', adjustments: { brightness: 10, contrast: -5 },
  focalPoint: { x: 0.25, y: 0.75 }, altText: 'Varanda ao entardecer', ...overrides,
});

function send(params: { readonly method: string; readonly path: string; readonly token?: string; readonly bytes?: Uint8Array; readonly edit?: string }) {
  const headers: Record<string, string> = params.token ? { authorization: `Bearer ${params.token}` } : {};
  let body: FormData | undefined;
  if (params.bytes) {
    body = new FormData();
    body.append('file', new Blob([Buffer.from(params.bytes)], { type: 'image/png' }), 'foto.png');
    if (params.edit !== undefined) body.append('edit', params.edit);
  }
  return context.application.router.handle(new Request(`http://localhost${params.path}`, { method: params.method, headers, body }), 'ip');
}

async function photosFrom(response: Response | undefined): Promise<Photos> {
  return dataOf<Photos>(JSON.parse((await response?.text()) || '{}') as Record<string, unknown>);
}

const fetchStatus = async (url: string): Promise<number | undefined> => (await context.application.router.handle(new Request(`http://localhost${url}`), 'ip'))?.status;

async function addPhoto(marker: number): Promise<Photo> {
  const photos = await photosFrom(await send({ method: 'POST', path: '/v1/settings/photos/gallery', token: ownerToken, bytes: png(marker) }));
  return photos.gallery[photos.gallery.length - 1] as Photo;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await clearCompanyMedia({ context, token: ownerToken });
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-versoes@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-versoes@teste.local', password }, ip: 'login-recepcao-versoes' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('versões das fotos', () => {
  test('foto nova vem sem edição, com foco no centro e sem texto', async () => {
    const photo = await addPhoto(1);
    expect(photo).toMatchObject({ isEdited: false, altText: '', focalPoint: { x: 0.5, y: 0.5 }, versionCount: 1, edit: null });
    expect(photo.url).toBe(photo.originalUrl);
  });

  test('salvar cria uma versão nova, guarda a original e leva foco e texto ao site', async () => {
    const photo = await addPhoto(2);
    const response = await send({ method: 'POST', path: `/v1/settings/photos/gallery/${photo.id}/versions`, token: ownerToken, bytes: png(50), edit: editOf() });
    expect(response?.status).toBe(201);
    const edited = (await photosFrom(response)).gallery.find((item) => item.id === photo.id) as Photo;
    expect(edited).toMatchObject({ id: photo.id, isEdited: true, versionCount: 2, altText: 'Varanda ao entardecer', focalPoint: { x: 0.25, y: 0.75 } });
    expect(edited.edit).toMatchObject({ rotation: 90, presetId: 'cover' });
    expect(edited.url).not.toBe(photo.url);
    expect(edited.originalUrl).toBe(photo.originalUrl);
    expect(await fetchStatus(edited.url)).toBe(200);
    expect(await fetchStatus(edited.originalUrl)).toBe(200);
    const site = dataOf<{ photos: { gallery: string[] }; photoDetails: { gallery: { altText: string; focalPoint: { x: number; y: number } }[] } }>(
      (await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body,
    );
    const index = (await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos', token: ownerToken }))).gallery.findIndex((item) => item.id === photo.id);
    expect(site.photos.gallery[index]).toBe(edited.url);
    expect(site.photoDetails.gallery[index]).toMatchObject({ altText: 'Varanda ao entardecer', focalPoint: { x: 0.25, y: 0.75 } });
  });

  test('uma segunda edição soma versão e voltar ao original mantém tudo', async () => {
    const photo = await addPhoto(3);
    const path = `/v1/settings/photos/gallery/${photo.id}`;
    await send({ method: 'POST', path: `${path}/versions`, token: ownerToken, bytes: png(60), edit: editOf({ altText: 'primeira' }) });
    const second = (await photosFrom(await send({ method: 'POST', path: `${path}/versions`, token: ownerToken, bytes: png(61), edit: editOf({ altText: 'segunda' }) }))).gallery.find((item) => item.id === photo.id) as Photo;
    expect(second).toMatchObject({ versionCount: 3, altText: 'segunda' });
    const reverted = (await photosFrom(await send({ method: 'POST', path: `${path}/revert`, token: ownerToken }))).gallery.find((item) => item.id === photo.id) as Photo;
    expect(reverted).toMatchObject({ isEdited: false, url: photo.originalUrl, altText: '', focalPoint: { x: 0.5, y: 0.5 }, versionCount: 3 });
    expect(await fetchStatus(second.url)).toBe(200);
    const again = (await photosFrom(await send({ method: 'POST', path: `${path}/versions`, token: ownerToken, bytes: png(62), edit: editOf({ altText: 'terceira' }) }))).gallery.find((item) => item.id === photo.id) as Photo;
    expect(again).toMatchObject({ versionCount: 4, altText: 'terceira', isEdited: true });
  });

  test('voltar ao original de foto nunca editada é recusado', async () => {
    const photo = await addPhoto(4);
    expect((await send({ method: 'POST', path: `/v1/settings/photos/gallery/${photo.id}/revert`, token: ownerToken }))?.status).toBe(400);
  });

  test('remover a foto apaga a original e todas as versões', async () => {
    const photo = await addPhoto(5);
    const path = `/v1/settings/photos/gallery/${photo.id}`;
    const edited = (await photosFrom(await send({ method: 'POST', path: `${path}/versions`, token: ownerToken, bytes: png(70), edit: editOf() }))).gallery.find((item) => item.id === photo.id) as Photo;
    expect((await send({ method: 'DELETE', path, token: ownerToken }))?.status).toBe(200);
    expect(await fetchStatus(edited.url)).toBe(404);
    expect(await fetchStatus(photo.originalUrl)).toBe(404);
  });

  test('edição inválida, foto de outra área ou desconhecida e arquivo falso são recusados', async () => {
    const photo = await addPhoto(6);
    const path = `/v1/settings/photos/gallery/${photo.id}/versions`;
    expect((await send({ method: 'POST', path, token: ownerToken, bytes: png(80) }))?.status).toBe(400);
    expect((await send({ method: 'POST', path, token: ownerToken, bytes: png(80), edit: '{nao e json' }))?.status).toBe(400);
    expect((await send({ method: 'POST', path, token: ownerToken, bytes: png(80), edit: editOf({ focalPoint: { x: 2, y: 0 } }) }))?.status).toBe(400);
    expect((await send({ method: 'POST', path, token: ownerToken, bytes: png(80), edit: editOf({ rotation: 45 }) }))?.status).toBe(400);
    expect((await send({ method: 'POST', path, token: ownerToken, bytes: new TextEncoder().encode('nao sou imagem'), edit: editOf() }))?.status).toBe(415);
    expect((await send({ method: 'POST', path: `/v1/settings/photos/hero/${photo.id}/versions`, token: ownerToken, bytes: png(80), edit: editOf() }))?.status).toBe(404);
    expect((await send({ method: 'POST', path: `/v1/settings/photos/gallery/${crypto.randomUUID()}/versions`, token: ownerToken, bytes: png(80), edit: editOf() }))?.status).toBe(404);
    expect((await listVersionCount(photo.id))).toBe(1);
  });

  test('recepção recebe 403 e quem não entrou recebe 401', async () => {
    const photo = await addPhoto(7);
    const path = `/v1/settings/photos/gallery/${photo.id}/versions`;
    expect((await send({ method: 'POST', path, token: frontDeskToken, bytes: png(90), edit: editOf() }))?.status).toBe(403);
    expect((await send({ method: 'POST', path, bytes: png(90), edit: editOf() }))?.status).toBe(401);
    expect((await send({ method: 'POST', path: `/v1/settings/photos/gallery/${photo.id}/revert`, token: frontDeskToken }))?.status).toBe(403);
  });
});

async function listVersionCount(id: string): Promise<number | undefined> {
  return (await photosFrom(await send({ method: 'GET', path: '/v1/settings/photos', token: ownerToken }))).gallery.find((item) => item.id === id)?.versionCount;
}
