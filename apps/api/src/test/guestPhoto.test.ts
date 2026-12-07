// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, productImages } from '@/infra/database/schema';

import { buildValidCpf } from './cpfFixture';
import { buildJpeg, buildPng } from './imageFixtures';
import { HOOK_TIMEOUT_MILLISECONDS, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PATH = `/v1/public/${SLUG}/guests/me/photo`;
let context: TestContext;
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

async function newGuest() {
  counter += 1;
  const phone = `(00) 95444-${String(2000 + counter)}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(7000 + counter), ip: `photo-${counter}`, name: `Hospede Foto ${String(counter)}` });
  const email = `hospede${phone.replace(/\D/g, '')}@exemplo.test`;
  const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, email));
  return { cookie, id: row?.id ?? '' };
}

function send(params: { readonly method: string; readonly cookie?: string; readonly bytes?: Uint8Array; readonly ifNoneMatch?: string }) {
  const form = new FormData();
  if (params.bytes) form.append('file', new Blob([Buffer.from(params.bytes)]), 'foto');
  const headers: Record<string, string> = {};
  if (params.cookie) headers['cookie'] = params.cookie;
  if (params.ifNoneMatch) headers['if-none-match'] = params.ifNoneMatch;
  return context.application.router.handle(new Request(`http://localhost${PATH}`, { method: params.method, headers, ...(params.bytes ? { body: form } : {}) }), `ip-${params.cookie ?? 'x'}`);
}

const photoRows = async () => (await database.select({ id: productImages.id }).from(productImages)).length;

describe('foto de perfil do hóspede', () => {
  test('envia, lê só com a sessão, troca apagando a anterior e remove', async () => {
    const guest = await newGuest();
    const before = await photoRows();
    expect((await send({ method: 'GET', cookie: guest.cookie }))?.status).toBe(404);
    const first = await send({ method: 'PUT', cookie: guest.cookie, bytes: buildPng({ width: 64, height: 64 }) });
    expect(first?.status).toBe(200);
    const firstVersion = dataOf<{ photoVersion: string | null }>(JSON.parse(await first!.text())).photoVersion;
    expect(firstVersion).not.toBeNull();
    const read = await send({ method: 'GET', cookie: guest.cookie });
    expect(read?.status).toBe(200);
    expect(read?.headers.get('content-type')).toBe('image/png');
    expect(read?.headers.get('cache-control')).toContain('private');
    expect((await send({ method: 'GET' }))?.status).toBe(401);
    const etag = read?.headers.get('etag') ?? '';
    expect((await send({ method: 'GET', cookie: guest.cookie, ifNoneMatch: etag }))?.status).toBe(304);
    const second = await send({ method: 'PUT', cookie: guest.cookie, bytes: buildJpeg({ width: 80, height: 80 }) });
    expect(dataOf<{ photoVersion: string | null }>(JSON.parse(await second!.text())).photoVersion).not.toBe(firstVersion);
    expect(await photoRows()).toBe(before + 1);
    const removed = await send({ method: 'DELETE', cookie: guest.cookie });
    expect(dataOf<{ photoVersion: string | null }>(JSON.parse(await removed!.text())).photoVersion).toBeNull();
    expect(await photoRows()).toBe(before);
    expect((await send({ method: 'GET', cookie: guest.cookie }))?.status).toBe(404);
  });

  test('recusa o que não é imagem, imagem grande demais e envio sem sessão; uma conta não vê a foto da outra', async () => {
    const guest = await newGuest();
    const other = await newGuest();
    const before = await photoRows();
    expect((await send({ method: 'PUT', cookie: guest.cookie, bytes: new TextEncoder().encode('<svg onload="x()"></svg>') }))?.status).toBe(415);
    expect((await send({ method: 'PUT', cookie: guest.cookie, bytes: new Uint8Array(3 * 1024 * 1024) }))?.status).toBe(413);
    expect((await send({ method: 'PUT', bytes: buildPng({ width: 8, height: 8 }) }))?.status).toBe(401);
    expect(await photoRows()).toBe(before);
    expect((await send({ method: 'PUT', cookie: guest.cookie, bytes: buildPng({ width: 8, height: 8 }) }))?.status).toBe(200);
    expect((await send({ method: 'GET', cookie: other.cookie }))?.status).toBe(404);
  });
});
