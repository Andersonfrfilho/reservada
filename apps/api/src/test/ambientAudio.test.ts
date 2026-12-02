// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { count, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { MAXIMUM_AMBIENT_AUDIO_BYTES, detectAudioMime } from '@/modules/media/ambientAudio';
import { resolveByteRange } from '@/modules/media/byteRange';

import { buildPng } from './imageFixtures';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const SAMPLE_BYTES = 4096;

function withHeader(header: readonly number[] | string, totalBytes = SAMPLE_BYTES): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(totalBytes);
  const head = typeof header === 'string' ? Array.from(header, (character) => character.charCodeAt(0)) : header;
  bytes.set(head);
  for (let index = head.length; index < totalBytes; index += 1) bytes[index] = index % 251;
  return bytes;
}

const FORMATS: Readonly<Record<string, { readonly bytes: Uint8Array; readonly mime: string }>> = {
  'MP3 com ID3': { bytes: withHeader('ID3\u0003\u0000\u0000'), mime: 'audio/mpeg' },
  'MP3 sem ID3 (quadro MPEG)': { bytes: withHeader([0xff, 0xfb, 0x90, 0x00]), mime: 'audio/mpeg' },
  AAC: { bytes: withHeader([0xff, 0xf1, 0x50, 0x80]), mime: 'audio/aac' },
  M4A: { bytes: withHeader('\u0000\u0000\u0000 ftypM4A '), mime: 'audio/mp4' },
  OGG: { bytes: withHeader('OggS'), mime: 'audio/ogg' },
  WAV: { bytes: withHeader('RIFF\u0000\u0000\u0000\u0000WAVE'), mime: 'audio/wav' },
};

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

function upload(params: { readonly bytes: Uint8Array; readonly token?: string }) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(params.bytes)], { type: 'audio/mpeg' }), 'som.mp3');
  return context.application.router.handle(new Request('http://localhost/v1/settings/ambient-audio', {
    method: 'POST', body: form, headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
  }), 'ip');
}

async function uploadedUrl(bytes: Uint8Array): Promise<string> {
  const response = await upload({ bytes, token: ownerToken });
  expect(response?.status).toBe(200);
  return dataOf<{ audioUrl: string }>(JSON.parse((await response?.text()) ?? '{}')).audioUrl;
}

function fetchMedia(url: string, headers: Record<string, string> = {}) {
  return context.application.router.handle(new Request(`http://localhost${url}`, { headers }), 'ip');
}

async function audioCount(): Promise<number> {
  const rows = await database.select({ total: count() }).from(productImages).where(eq(productImages.mime, 'audio/mpeg'));
  return rows[0]?.total ?? 0;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await context.request({ method: 'DELETE', path: '/v1/settings/ambient-audio', token: ownerToken });
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-audio@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-audio@teste.local', password }, ip: 'login-recepcao-audio' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.request({ method: 'DELETE', path: '/v1/settings/ambient-audio', token: ownerToken });
  await context.stop();
});

describe('detecção pelos bytes', () => {
  for (const [name, format] of Object.entries(FORMATS)) {
    test(`reconhece ${name}`, () => expect(detectAudioMime(format.bytes)).toBe(format.mime));
  }

  test('recusa imagem, texto e bytes aleatórios', () => {
    expect(detectAudioMime(buildPng({ width: 4, height: 4 }))).toBeUndefined();
    expect(detectAudioMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeUndefined();
    expect(detectAudioMime(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toBeUndefined();
    expect(detectAudioMime(new Uint8Array())).toBeUndefined();
  });
});

describe('resolveByteRange', () => {
  test('intervalo fechado, aberto e de sufixo', () => {
    expect(resolveByteRange({ header: 'bytes=0-99', size: 1000 })).toEqual({ start: 0, end: 99 });
    expect(resolveByteRange({ header: 'bytes=900-', size: 1000 })).toEqual({ start: 900, end: 999 });
    expect(resolveByteRange({ header: 'bytes=-100', size: 1000 })).toEqual({ start: 900, end: 999 });
    expect(resolveByteRange({ header: 'bytes=990-5000', size: 1000 })).toEqual({ start: 990, end: 999 });
  });

  test('fora do arquivo é 416; sem cabeçalho ou ilegível devolve tudo', () => {
    expect(resolveByteRange({ header: 'bytes=1000-', size: 1000 })).toBe('unsatisfiable');
    expect(resolveByteRange({ header: 'bytes=50-10', size: 1000 })).toBe('unsatisfiable');
    expect(resolveByteRange({ header: null, size: 1000 })).toBeUndefined();
    expect(resolveByteRange({ header: 'bytes=0-1,5-9', size: 1000 })).toBeUndefined();
    expect(resolveByteRange({ header: 'items=0-1', size: 1000 })).toBeUndefined();
  });
});

describe('envio do áudio pelo painel', () => {
  test('cada formato válido é aceito e servido com o tipo detectado pelos bytes', async () => {
    for (const [name, format] of Object.entries(FORMATS)) {
      const url = await uploadedUrl(format.bytes);
      const served = await fetchMedia(url);
      expect({ name, mime: served?.headers.get('content-type') }).toEqual({ name, mime: format.mime });
    }
  });

  test('imagem com nome de áudio, bytes aleatórios e arquivo vazio são recusados com 415', async () => {
    expect((await upload({ bytes: buildPng({ width: 4, height: 4 }), token: ownerToken }))?.status).toBe(415);
    expect((await upload({ bytes: new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]), token: ownerToken }))?.status).toBe(415);
    expect((await upload({ bytes: new Uint8Array(), token: ownerToken }))?.status).toBe(415);
  });

  test('mais de 8 MB é recusado com 413 e o áudio atual continua', async () => {
    const current = await uploadedUrl(FORMATS['MP3 com ID3']?.bytes ?? new Uint8Array());
    const response = await upload({ bytes: withHeader('ID3\u0003', MAXIMUM_AMBIENT_AUDIO_BYTES + 1), token: ownerToken });
    expect(response?.status).toBe(413);
    expect((await context.request({ method: 'GET', path: '/v1/settings/ambient-audio', token: ownerToken })).body['data']).toEqual({ audioUrl: current });
  });

  test('só quem gerencia as configurações envia; sem login é 401', async () => {
    expect((await upload({ bytes: FORMATS['WAV']?.bytes ?? new Uint8Array() }))?.status).toBe(401);
    expect((await upload({ bytes: FORMATS['WAV']?.bytes ?? new Uint8Array(), token: frontDeskToken }))?.status).toBe(403);
  });

  test('o áudio não é aceito como foto nem como marca', async () => {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(FORMATS['MP3 com ID3']?.bytes ?? new Uint8Array())]), 'x.png');
    const response = await context.application.router.handle(new Request('http://localhost/v1/settings/brand/logo', { method: 'POST', body: form, headers: { authorization: `Bearer ${ownerToken}` } }), 'ip');
    expect(response?.status).toBe(415);
  });

  test('trocar remove o arquivo anterior; remover volta ao som gerado; o painel salvando o formulário não perde o áudio', async () => {
    await context.request({ method: 'DELETE', path: '/v1/settings/ambient-audio', token: ownerToken });
    const before = await audioCount();
    const first = await uploadedUrl(FORMATS['MP3 com ID3']?.bytes ?? new Uint8Array());
    const second = await uploadedUrl(withHeader('ID3\u0003\u0000\u0000', 2048));
    expect(second).not.toBe(first);
    expect((await fetchMedia(first))?.status).toBe(404);
    expect(await audioCount()).toBe(before + 1);

    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    const saved = await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: { ...settings, ambientSound: { isEnabled: true, isAnimated: false, audioId: 'tentativa-de-injecao' } } });
    expect(saved.status).toBe(200);
    const site = dataOf<{ ambientSound: { isEnabled: boolean; audioUrl: string | null; audioId?: string } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.ambientSound).toMatchObject({ isEnabled: true, audioUrl: second });
    expect(site.ambientSound.audioId).toBeUndefined();

    await context.request({ method: 'DELETE', path: '/v1/settings/ambient-audio', token: ownerToken });
    expect((await fetchMedia(second))?.status).toBe(404);
    const without = dataOf<{ ambientSound: { isEnabled: boolean; audioUrl: string | null } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(without.ambientSound).toMatchObject({ isEnabled: true, audioUrl: null });
    expect(await audioCount()).toBe(before);
  });
});

describe('entrega com Range', () => {
  const bytes = withHeader('ID3\u0003\u0000\u0000', 1000);
  let url = '';

  beforeAll(async () => {
    url = await uploadedUrl(bytes);
  });

  test('resposta inteira anuncia Range, ETag e cache longo imutável', async () => {
    const response = await fetchMedia(url);
    expect(response?.status).toBe(200);
    expect(response?.headers.get('accept-ranges')).toBe('bytes');
    expect(response?.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response?.headers.get('etag')).toBeTruthy();
    expect(new Uint8Array((await response?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(bytes);
  });

  test('Range fechado, aberto e de sufixo respondem 206 com o trecho certo', async () => {
    const closed = await fetchMedia(url, { range: 'bytes=10-19' });
    expect(closed?.status).toBe(206);
    expect(closed?.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect(closed?.headers.get('content-length')).toBe('10');
    expect(new Uint8Array((await closed?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(bytes.slice(10, 20));
    const open = await fetchMedia(url, { range: 'bytes=990-' });
    expect(open?.headers.get('content-range')).toBe('bytes 990-999/1000');
    const suffix = await fetchMedia(url, { range: 'bytes=-4' });
    expect(new Uint8Array((await suffix?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(bytes.slice(996));
  });

  test('Range fora do arquivo é 416 com o tamanho; If-Range com outro ETag devolve tudo', async () => {
    const outside = await fetchMedia(url, { range: 'bytes=5000-' });
    expect(outside?.status).toBe(416);
    expect(outside?.headers.get('content-range')).toBe('bytes */1000');
    const stale = await fetchMedia(url, { range: 'bytes=0-9', 'if-range': '"outro"' });
    expect(stale?.status).toBe(200);
    expect((await stale?.arrayBuffer())?.byteLength).toBe(1000);
  });

  test('If-None-Match com o ETag atual responde 304', async () => {
    const etag = (await fetchMedia(url))?.headers.get('etag') ?? '';
    expect((await fetchMedia(url, { 'if-none-match': etag }))?.status).toBe(304);
  });
});
