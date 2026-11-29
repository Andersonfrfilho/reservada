// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import sharp from 'sharp';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import { MAXIMUM_STICKER_BYTES, STICKER_SIDE } from '@/modules/bot/welcomeSticker/welcomeSticker.constant';
import { pickStickerSource, renderStickerWebp } from '@/modules/bot/welcomeSticker/stickerImage';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

type StickerView = { isEnabled: boolean; sendMode: string; style: string; hasLightVariant: boolean; assistantName: string; assistantAvatarUrl: string | null; previewUrl: string | null; generatedAt: string | null };

const SOLID = { r: 26, g: 122, b: 109, alpha: 1 } as const;
let context: TestContext;
let ownerToken: string;
let messageCounter = 0;
let phoneCounter = 0;

async function solidPng(params: { readonly width: number; readonly height: number }): Promise<Uint8Array> {
  return sharp({ create: { width: params.width, height: params.height, channels: 4, background: SOLID } }).png().toBuffer();
}

async function uploadBrand(params: { readonly slot: 'logo' | 'mark' | 'light' | 'assistantAvatar'; readonly bytes: Uint8Array }): Promise<void> {
  const form = new FormData();
  form.set('file', new File([params.bytes], `${params.slot}.png`, { type: 'image/png' }));
  const response = await context.application.router.handle(new Request(`http://localhost/v1/settings/brand/${params.slot}`, {
    method: 'POST', headers: { authorization: `Bearer ${ownerToken}` }, body: form,
  }), '127.0.0.1');
  expect(response?.status).toBe(200);
}

async function readSticker(): Promise<StickerView> {
  return dataOf<StickerView>((await context.request({ method: 'GET', path: '/v1/bot/welcome-sticker', token: ownerToken })).body);
}

async function saveSettings(settings: { isEnabled: boolean; sendMode: string; style?: string; assistantName?: string }): Promise<void> {
  const response = await context.request({ method: 'PUT', path: '/v1/bot/welcome-sticker', token: ownerToken, body: settings });
  expect(response.status).toBe(200);
}

// One message from a phone nobody wrote from before; returns how many stickers the contact got.
async function stickersAfterMessage(params: { readonly phone: string; readonly text: string }): Promise<number> {
  const before = context.sent.length;
  messageCounter += 1;
  const payload = buildInboundTextPayload({ from: params.phone, profileName: 'Maria', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '', text: params.text });
  (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]!.changes[0]!.value.messages[0]!.id = `wamid.sticker-${messageCounter}`;
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  await context.application.whatsapp.worker.drain();
  return context.sent.slice(before).filter((message) => message.kind === 'sticker').length;
}

function newPhone(): string {
  phoneCounter += 1;
  return `55009911${String(phoneCounter).padStart(4, '0')}`;
}

async function fetchPreview(url: string): Promise<Buffer> {
  const response = await context.application.router.handle(new Request(`http://localhost${url}`), '127.0.0.1');
  return Buffer.from(await response!.arrayBuffer());
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(() => context.stop());

describe('sticker image', () => {
  test('is a static 512 × 512 WebP with a transparent background and at most 100 KB', async () => {
    const webp = await renderStickerWebp({ bytes: await solidPng({ width: 400, height: 100 }), style: 'original' });
    const { width, height, format, hasAlpha, pages } = await sharp(webp).metadata();
    expect({ width, height, format, hasAlpha }).toEqual({ width: STICKER_SIDE, height: STICKER_SIDE, format: 'webp', hasAlpha: true });
    expect(pages ?? 1).toBe(1);
    expect(webp.byteLength).toBeLessThanOrEqual(MAXIMUM_STICKER_BYTES);
    const { data } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
  });

  test('draws a vector logo, never cropping or stretching it', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100" fill="#123456"/></svg>');
    const webp = await renderStickerWebp({ bytes: svg, style: 'original' });
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    const pixelAt = (x: number, y: number): number => data[(y * info.width + x) * info.channels + 3] ?? 0;
    expect(pixelAt(STICKER_SIDE / 2, STICKER_SIDE / 2)).toBe(255);
    expect(pixelAt(STICKER_SIDE / 2, 20)).toBe(0);
    expect(pixelAt(2, STICKER_SIDE / 2)).toBe(0);
  });

  test.each(['light', 'outline', 'original'] as const)('the %s style is a valid 512 × 512 WebP under 100 KB with transparency', async (style) => {
    const logo = await sharp({ create: { width: 360, height: 240, channels: 4, background: SOLID } }).png().toBuffer();
    const webp = await renderStickerWebp({ bytes: logo, style });
    const { width, height, format, hasAlpha } = await sharp(webp).metadata();
    expect({ width, height, format, hasAlpha }).toEqual({ width: STICKER_SIDE, height: STICKER_SIDE, format: 'webp', hasAlpha: true });
    expect(webp.byteLength).toBeLessThanOrEqual(MAXIMUM_STICKER_BYTES);
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
    expect(data[(20 * info.width + 20) * info.channels + 3]).toBe(0);
  });

  test('the outline style puts a white border around the art, and the other styles do not', async () => {
    const logo = await sharp({ create: { width: 200, height: 200, channels: 4, background: SOLID } }).png().toBuffer();
    async function pixel(style: 'outline' | 'original'): Promise<number[]> {
      const { data, info } = await sharp(await renderStickerWebp({ bytes: logo, style })).raw().toBuffer({ resolveWithObject: true });
      // The art starts at 44 with the outline and at 28 without, so 36 is in the border of one and in the art of the other.
      const offset = (STICKER_SIDE / 2 * info.width + 36) * info.channels;
      return [...data.subarray(offset, offset + 4)];
    }
    const outlined = await pixel('outline');
    expect(outlined[3]).toBe(255);
    expect(outlined.slice(0, 3).every((channel) => channel >= 250)).toBe(true);
    expect((await pixel('original'))[3]).toBe(255);
    expect((await pixel('original')).slice(0, 3)).not.toEqual([255, 255, 255]);
  });

  test('uses the symbol instead of a wide logo, and the logo when it is not wide or there is no symbol', () => {
    expect(pickStickerSource({ hasLogo: true, hasMark: true, logoAspectRatio: 4 })).toBe('mark');
    expect(pickStickerSource({ hasLogo: true, hasMark: true, logoAspectRatio: 1.2 })).toBe('logo');
    expect(pickStickerSource({ hasLogo: true, hasMark: false, logoAspectRatio: 4 })).toBe('logo');
    expect(pickStickerSource({ hasLogo: false, hasMark: true, logoAspectRatio: undefined })).toBe('mark');
    expect(pickStickerSource({ hasLogo: false, hasMark: false, logoAspectRatio: undefined })).toBeUndefined();
  });
});

describe('welcome sticker', () => {
  test('is on for the first contact by default and the preview is the generated sticker', async () => {
    await uploadBrand({ slot: 'logo', bytes: await solidPng({ width: 300, height: 300 }) });
    const view = await readSticker();
    expect(view).toMatchObject({ isEnabled: true, sendMode: 'first_contact', style: 'outline' });
    const preview = await sharp(await fetchPreview(view.previewUrl ?? '')).metadata();
    expect({ width: preview.width, height: preview.height, format: preview.format }).toEqual({ width: 512, height: 512, format: 'webp' });
  });

  test('goes out once per first contact, before the welcome, and never again to the same contact', async () => {
    const phone = newPhone();
    const before = context.sent.length;
    expect(await stickersAfterMessage({ phone, text: 'oi' })).toBe(1);
    const kinds = context.sent.slice(before).map((message) => message.kind);
    expect(kinds[0]).toBe('sticker');
    expect(kinds.slice(1)).not.toContain('sticker');
    expect(await stickersAfterMessage({ phone, text: 'oi de novo' })).toBe(0);
    expect(await stickersAfterMessage({ phone: newPhone(), text: 'oi' })).toBe(1);
  });

  test('shows in the conversation as a sticker with a link the panel can display', async () => {
    const phone = newPhone();
    await stickersAfterMessage({ phone, text: 'oi' });
    const conversations = dataOf<{ id: string; whatsappNumber: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const conversation = conversations.find((item) => item.whatsappNumber.endsWith(phone.slice(-6)));
    const messages = dataOf<{ type: string; mediaUrl?: string; mimeType?: string }[]>(
      (await context.request({ method: 'GET', path: `/v1/conversations/${conversation?.id}/messages`, token: ownerToken })).body,
    );
    const sticker = messages.find((message) => message.type === 'sticker');
    expect(sticker?.mimeType).toBe('image/webp');
    expect(sticker?.mediaUrl).toStartWith('/v1/public/');
    expect((await fetchPreview(sticker?.mediaUrl ?? '')).byteLength).toBeGreaterThan(0);
  });

  test('does not go out when switched off', async () => {
    await saveSettings({ isEnabled: false, sendMode: 'first_contact' });
    expect(await stickersAfterMessage({ phone: newPhone(), text: 'oi' })).toBe(0);
    expect((await readSticker()).isEnabled).toBe(false);
  });

  test('every-session mode hands the sticker over each time, first-contact mode only the first time', async () => {
    const { tenantsService, mediaStore } = context.application.services;
    const service = new WelcomeStickerService(database, tenantsService, mediaStore);
    const [{ id: tenantId = '' } = {}] = await database.select({ id: tenants.id }).from(tenants);
    const phone = newPhone();
    await saveSettings({ isEnabled: true, sendMode: 'first_contact' });
    expect(await service.resolveToSend({ tenantId, phone })).toBeDefined();
    expect(await service.resolveToSend({ tenantId, phone })).toBeUndefined();
    await saveSettings({ isEnabled: true, sendMode: 'every_session' });
    expect(await service.resolveToSend({ tenantId, phone })).toBeDefined();
    expect(await service.resolveToSend({ tenantId, phone })).toBeDefined();
  });

  test('keeps the chosen style, draws again when it changes and falls back to the logo without a light variant', async () => {
    await uploadBrand({ slot: 'logo', bytes: await solidPng({ width: 200, height: 200 }) });
    await context.request({ method: 'DELETE', path: '/v1/settings/brand/light', token: ownerToken });
    const outlined = await readSticker();
    expect(outlined.style).toBe('outline');
    await saveSettings({ isEnabled: true, sendMode: 'first_contact', style: 'original' });
    const original = await readSticker();
    expect(original.style).toBe('original');
    expect(original.previewUrl).not.toBe(outlined.previewUrl);
    expect(await readSticker()).toMatchObject({ style: 'original', previewUrl: original.previewUrl });
    await saveSettings({ isEnabled: true, sendMode: 'first_contact', style: 'light' });
    const withoutLight = await readSticker();
    expect(withoutLight).toMatchObject({ style: 'light', hasLightVariant: false });
    expect(withoutLight.previewUrl).not.toBe(original.previewUrl);
    await uploadBrand({ slot: 'light', bytes: await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer() });
    const withLight = await readSticker();
    expect(withLight.hasLightVariant).toBe(true);
    expect(withLight.previewUrl).not.toBe(withoutLight.previewUrl);
    const { data, info } = await sharp(await fetchPreview(withLight.previewUrl ?? '')).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray((256 * info.width + 256) * info.channels, (256 * info.width + 256) * info.channels + 3)]).toEqual([255, 255, 255]);
    await saveSettings({ isEnabled: true, sendMode: 'first_contact' });
    expect((await readSticker()).style).toBe('light');
    await saveSettings({ isEnabled: true, sendMode: 'first_contact', style: 'outline' });
  });

  test('refuses a style that does not exist', async () => {
    const response = await context.request({ method: 'PUT', path: '/v1/bot/welcome-sticker', token: ownerToken, body: { isEnabled: true, sendMode: 'first_contact', style: 'neon' } });
    expect(response.status).toBe(400);
  });

  test('is not sent by a company without a logo or symbol', async () => {
    await Promise.all(['logo', 'mark'].map((slot) => context.request({ method: 'DELETE', path: `/v1/settings/brand/${slot}`, token: ownerToken })));
    expect(await stickersAfterMessage({ phone: newPhone(), text: 'oi' })).toBe(0);
    expect((await readSticker()).previewUrl).toBeNull();
  });

  test('is drawn again when the brand changes, and on demand', async () => {
    await uploadBrand({ slot: 'logo', bytes: await solidPng({ width: 200, height: 200 }) });
    const first = await readSticker();
    await uploadBrand({ slot: 'logo', bytes: await solidPng({ width: 220, height: 220 }) });
    const afterBrandChange = await readSticker();
    expect(afterBrandChange.previewUrl).not.toBe(first.previewUrl);
    const regenerated = dataOf<StickerView>((await context.request({ method: 'POST', path: '/v1/bot/welcome-sticker/regenerate', token: ownerToken })).body);
    expect(regenerated.previewUrl).not.toBe(afterBrandChange.previewUrl);
  });

  test('only staff with the robot permission can change it', async () => {
    const response = await context.request({ method: 'PUT', path: '/v1/bot/welcome-sticker', body: { isEnabled: true, sendMode: 'first_contact' } });
    expect(response.status).toBe(401);
  });

  test('refuses a send mode that does not exist', async () => {
    const response = await context.request({ method: 'PUT', path: '/v1/bot/welcome-sticker', token: ownerToken, body: { isEnabled: true, sendMode: 'always' } });
    expect(response.status).toBe(400);
  });
});

describe('assistant avatar sticker', () => {
  async function noisyPhoto(): Promise<Uint8Array> {
    const raw = Buffer.alloc(600 * 600 * 3);
    for (let index = 0; index < raw.length; index += 1) raw[index] = (index * 7919) % 251;
    return sharp(raw, { raw: { width: 600, height: 600, channels: 3 } }).jpeg().toBuffer();
  }

  test('is a round 512 x 512 WebP under 100 KB that keeps the picture background inside the circle', async () => {
    const webp = await renderStickerWebp({ bytes: await noisyPhoto(), style: 'avatar' });
    const { width, height, format, hasAlpha } = await sharp(webp).metadata();
    expect({ width, height, format, hasAlpha }).toEqual({ width: STICKER_SIDE, height: STICKER_SIDE, format: 'webp', hasAlpha: true });
    expect(webp.byteLength).toBeLessThanOrEqual(MAXIMUM_STICKER_BYTES);
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number): number => data[(y * info.width + x) * info.channels + 3] ?? 0;
    expect(alphaAt(2, 2)).toBe(0);
    expect(alphaAt(STICKER_SIDE / 2, STICKER_SIDE / 2)).toBe(255);
    expect(alphaAt(STICKER_SIDE / 2, 14)).toBe(255);
  });

  test('with an avatar the default look becomes the avatar sticker, and the name is saved for the texts', async () => {
    await uploadBrand({ slot: 'assistantAvatar', bytes: await noisyPhoto() });
    await saveSettings({ isEnabled: true, sendMode: 'first_contact', assistantName: 'Sofia' });
    const view = await readSticker();
    expect(view).toMatchObject({ style: 'avatar', assistantName: 'Sofia' });
    expect(view.assistantAvatarUrl).toStartWith('/v1/public/');
    const preview = await sharp(await fetchPreview(view.previewUrl ?? '')).metadata();
    expect({ width: preview.width, height: preview.height }).toEqual({ width: 512, height: 512 });
    await saveSettings({ isEnabled: true, sendMode: 'first_contact', style: 'original' });
    expect((await readSticker()).style).toBe('original');
    await context.request({ method: 'DELETE', path: '/v1/settings/brand/assistantAvatar', token: ownerToken });
    expect((await readSticker()).assistantAvatarUrl).toBeNull();
  });
});
