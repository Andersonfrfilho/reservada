// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const TEST_CONTACT = '05500977776666';
const REAL_CONTACT = '5500977775555';
const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let context: TestContext;
let ownerToken: string;

type HistoryItem = { direction: string; body?: string };

function sign(rawBody: string, secret: string): Record<string, string> {
  return { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`, 'content-type': 'application/json' };
}

async function simulatorText(text: string): Promise<{ status: number; history: HistoryItem[] }> {
  const response = await context.request({ method: 'POST', path: '/v1/simulator/inbound', token: ownerToken, body: { command: { kind: 'text', from: TEST_CONTACT, text } } });
  return { status: response.status, history: (dataOf<HistoryItem[]>(response.body) ?? []) };
}

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'meta', APP_ENV: 'staging' } });
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('hybrid mode: real Meta channel plus the test simulator (staging)', () => {
  test('mounts the real webhook: GET verify uses META_VERIFY_TOKEN', async () => {
    const path = '/v1/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=77&hub.verify_token=';
    const ok = await context.application.router.handle(new Request(`http://localhost${path}${environment.META_VERIFY_TOKEN}`), 'ip');
    expect(await ok?.text()).toBe('77');
    expect((await context.application.router.handle(new Request(`http://localhost${path}wrong`), 'ip'))?.status).toBe(403);
  });

  test('the simulator is announced to the panel and the connection page', async () => {
    const connection = dataOf<{ mode: string; isSimulatorEnabled: boolean; webhookUrl: string | null }>((await context.request({ method: 'GET', path: '/v1/whatsapp/connection', token: ownerToken })).body);
    expect(connection).toMatchObject({ mode: 'meta', isSimulatorEnabled: true });
    expect(connection.webhookUrl).toContain('/v1/webhooks/whatsapp');
    const me = await context.request({ method: 'GET', path: '/v1/me', token: ownerToken });
    expect(dataOf<{ isSimulatorEnabled: boolean }>(me.body).isSimulatorEnabled).toBe(true);
  });

  test('simulated inbound runs the bot and the reply stays in the preview channel: Meta gets no request', async () => {
    const { status, history } = await simulatorText('oi');
    expect(status).toBe(200);
    expect(history.some((item) => item.direction === 'outbound')).toBe(true);
    expect(context.sent).toHaveLength(0);
    expect(context.graphRequests).toHaveLength(0);
  });

  test('a staff reply to the test contact never reaches Meta either', async () => {
    const conversations = dataOf<{ id: string; whatsappNumber?: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const conversationId = conversations[0]?.id ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/conversations/${conversationId}/takeover`, token: ownerToken })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: `/v1/conversations/${conversationId}/messages`, token: ownerToken, body: { text: 'Olá, sou da equipe' } })).status).toBe(201);
    expect(context.graphRequests).toHaveLength(0);
  });

  test('a file from the test contact comes from preview storage, never from a Meta download', async () => {
    const stored = await context.request({ method: 'POST', path: '/v1/preview/media', token: ownerToken, body: { base64: ONE_PIXEL_PNG, mimeType: 'image/png', filename: 'foto.png' } });
    expect(stored.status).toBe(200);
    const { mediaId } = dataOf<{ mediaId: string }>(stored.body);
    const sent = await context.request({ method: 'POST', path: '/v1/simulator/inbound', token: ownerToken, body: { command: { kind: 'media', from: TEST_CONTACT, mediaType: 'image', mediaId, mimeType: 'image/png', filename: 'foto.png' } } });
    expect(sent.status).toBe(200);
    expect(context.graphRequests).toHaveLength(0);
  });

  test('the simulator signs with its own per-boot secret, never the Meta one', async () => {
    const { simulator, appSecret } = context.application.whatsapp;
    expect(simulator?.appSecret).toBeTruthy();
    expect(simulator?.appSecret).not.toBe(environment.META_APP_SECRET);
    expect(simulator?.appSecret).not.toBe(appSecret);
    const rawBody = JSON.stringify(buildInboundTextPayload({ from: REAL_CONTACT, text: 'forjada', profileName: 'X', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' }));
    const forged = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: sign(rawBody, simulator?.appSecret ?? '') });
    expect(forged.status).toBe(401);
  });

  test('a real number still goes through the signed Meta webhook and is answered through Meta', async () => {
    const rawBody = JSON.stringify(buildInboundTextPayload({ from: REAL_CONTACT, text: 'oi', profileName: 'Carla', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' }));
    const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: sign(rawBody, environment.META_APP_SECRET ?? '') });
    expect(response.status).toBe(200);
    await context.application.whatsapp.worker.drain();
    expect(context.sent.length).toBeGreaterThan(0);
    expect(context.sent.every((message) => message.to === REAL_CONTACT)).toBe(true);
  });

  test('SIMULATOR_ENABLED=false turns the simulator off while the real channel stays', async () => {
    const off = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'meta', APP_ENV: 'staging', SIMULATOR_ENABLED: 'false' } });
    try {
      const token = await off.loginAsOwner();
      expect((await off.request({ method: 'POST', path: '/v1/simulator/inbound', token, body: { command: { kind: 'text', from: TEST_CONTACT, text: 'oi' } } })).status).toBe(404);
      expect(off.application.whatsapp.simulator).toBeUndefined();
    } finally { await off.stop(); }
  });
});

describe('production: no simulator at all', () => {
  test('simulator and preview upload routes answer 404, the connection says so, the real webhook stays', async () => {
    const production = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'meta', APP_ENV: 'production', SIMULATOR_ENABLED: 'true' } });
    try {
      const token = await production.loginAsOwner();
      const probes = [
        { method: 'POST', path: '/v1/simulator/inbound', body: { command: { kind: 'text', from: TEST_CONTACT, text: 'oi' } } },
        { method: 'GET', path: `/v1/simulator/conversations?phone=${TEST_CONTACT}` },
        { method: 'DELETE', path: `/v1/simulator/conversations?phone=${TEST_CONTACT}` },
        { method: 'POST', path: '/v1/preview/media', body: { base64: ONE_PIXEL_PNG, mimeType: 'image/png', filename: 'x.png' } },
      ];
      for (const probe of probes) expect((await production.request({ ...probe, token })).status).toBe(404);
      expect(production.application.whatsapp.simulator).toBeUndefined();
      const connection = dataOf<{ isSimulatorEnabled: boolean }>((await production.request({ method: 'GET', path: '/v1/whatsapp/connection', token })).body);
      expect(connection.isSimulatorEnabled).toBe(false);
      expect(dataOf<{ isSimulatorEnabled: boolean }>((await production.request({ method: 'GET', path: '/v1/me', token })).body).isSimulatorEnabled).toBe(false);
      const verify = await production.application.router.handle(new Request(`http://localhost/v1/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=5&hub.verify_token=${environment.META_VERIFY_TOKEN}`), 'ip');
      expect(await verify?.text()).toBe('5');
    } finally { await production.stop(); }
  });
});
