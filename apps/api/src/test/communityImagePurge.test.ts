// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { guestAccounts, productImages, reservations, tenants } from '@/infra/database/schema';
import { ProductImagesStore, PRODUCT_IMAGE_PATH } from '@/modules/catalog/productImages';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { CommunityImagePurgeService } from '@/modules/content/communityImagePurge.service';
import { GuestsService } from '@/modules/guests/guests.service';

import { buildValidCpf } from './cpfFixture';
import { HOOK_TIMEOUT_MILLISECONDS, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const POSTS_PATH = '/v1/content/community/posts';
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const TWO_HOURS_MILLISECONDS = 2 * 60 * 60_000;
const author = new GuestCommunityAuthor(database, new GuestsService(database, {} as never, environment.GUEST_IDENTITY_PEPPER ?? 'test-pepper-with-enough-length'));
const store = new ProductImagesStore(database);
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

type Guest = { readonly cookie: string; readonly accountId: string };
type Photo = { readonly key: string; readonly markdown: string };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function newGuest(): Promise<Guest> {
  counter += 1;
  const phone = `(00) 94444-${String(1000 + counter)}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(9700 + counter), ip: `purge-signup-${counter}`, name: 'Maria Souza' });
  const accountId = (await author.resolveAuthor({ headers: { cookie } }))?.accountId ?? '';
  await database.update(guestAccounts).set({ email: `purge-${counter}@exemplo.test` }).where(eq(guestAccounts.id, accountId));
  await database.insert(reservations).values({
    tenantId, code: `PG-${String(counter).padStart(5, '0')}`, guestAccountId: accountId, channel: 'panel', kind: 'lodging',
    guestName: 'Maria Souza', guestPhone: phone.replace(/\D/g, ''), checkIn: '2020-03-10', checkOut: '2020-03-12', guests: 2, adults: 2, status: 'confirmed',
  });
  return { cookie, accountId };
}

async function addPhoto(params: { readonly guest: Guest; readonly ageMilliseconds: number }): Promise<Photo> {
  const { key } = await store.save({ tenantId, bytes: PNG_BYTES });
  const url = `http://localhost${PRODUCT_IMAGE_PATH}/${key}`;
  const createdAt = new Date(Date.now() - params.ageMilliseconds).toISOString();
  await database.execute(sql`INSERT INTO content.community_images (company_id, account_id, storage_key, url, created_at) VALUES (${tenantId}, ${params.guest.accountId}, ${key}, ${url}, ${createdAt}::timestamptz)`);
  return { key, markdown: `![foto](${url})` };
}

const oldPhoto = (guest: Guest): Promise<Photo> => addPhoto({ guest, ageMilliseconds: TWO_HOURS_MILLISECONDS });
const guestCall = (guest: Guest, init: { method: string; path: string; body?: unknown }) => context.request({ ...init, headers: { cookie: guest.cookie }, ip: `purge-author-${counter}` });

async function createPost(guest: Guest, photos: readonly Photo[]): Promise<string> {
  const created = await guestCall(guest, { method: 'POST', path: POSTS_PATH, body: { title: 'Fim de semana', body: `Foi ótimo.\n\n${photos.map((photo) => photo.markdown).join('\n\n')}` } });
  expect(created.status).toBe(201);
  return dataOf<{ id: string }>(created.body).id;
}

async function submitPost(guest: Guest, id: string): Promise<void> {
  expect((await guestCall(guest, { method: 'POST', path: `${POSTS_PATH}/${id}/submit`, body: { termsAccepted: true } })).status).toBe(200);
}

const staffPost = (path: string, body?: unknown) => context.request({ method: 'POST', path: `/v1/content/posts/${path}`, token: ownerToken, ...(body ? { body } : {}) });

async function isStored(photo: Photo): Promise<boolean> {
  const bytes = await database.select({ id: productImages.id }).from(productImages).where(eq(productImages.id, photo.key));
  const registered = await database.execute(sql`SELECT 1 FROM content.community_images WHERE company_id = ${tenantId} AND storage_key = ${photo.key}`);
  expect(bytes.length > 0).toBe(registered.length > 0);
  return bytes.length > 0;
}

describe('guest photo purge', () => {
  test('deleting the post by its author removes its photos, bytes and registry rows', async () => {
    const guest = await newGuest();
    const photo = await oldPhoto(guest);
    const id = await createPost(guest, [photo]);
    expect(await isStored(photo)).toBe(true);
    expect((await guestCall(guest, { method: 'DELETE', path: `${POSTS_PATH}/${id}` })).status).toBe(204);
    expect(await isStored(photo)).toBe(false);
  });

  test('a photo still used by another live post of the author survives the deletion', async () => {
    const guest = await newGuest();
    const shared = await oldPhoto(guest);
    const first = await createPost(guest, [shared]);
    await createPost(guest, [shared]);
    expect((await guestCall(guest, { method: 'DELETE', path: `${POSTS_PATH}/${first}` })).status).toBe(204);
    expect(await isStored(shared)).toBe(true);
  });

  test('a rejected post keeps its photos so the author can fix it and send it again', async () => {
    const guest = await newGuest();
    const photo = await oldPhoto(guest);
    const id = await createPost(guest, [photo]);
    await submitPost(guest, id);
    expect((await staffPost(`${id}/reject`, { note: 'Fora do tema.' })).status).toBe(200);
    expect(await isStored(photo)).toBe(true);
  });

  test('archiving by the team removes the photos', async () => {
    const guest = await newGuest();
    const photo = await oldPhoto(guest);
    const id = await createPost(guest, [photo]);
    await submitPost(guest, id);
    expect((await context.request({ method: 'POST', path: '/v1/content/posts/moderation', token: ownerToken, body: { action: 'archive', ids: [id] } })).status).toBe(200);
    expect(await isStored(photo)).toBe(false);
  });

  test('approving a revision that dropped a photo removes only that photo', async () => {
    const guest = await newGuest();
    const kept = await oldPhoto(guest);
    const dropped = await oldPhoto(guest);
    const id = await createPost(guest, [kept, dropped]);
    await submitPost(guest, id);
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    expect((await guestCall(guest, { method: 'PATCH', path: `${POSTS_PATH}/${id}`, body: { body: `Só uma.\n\n${kept.markdown}` } })).status).toBe(200);
    expect(await isStored(dropped)).toBe(true);
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    expect(await isStored(dropped)).toBe(false);
    expect(await isStored(kept)).toBe(true);
  });

  test('a photo uploaded moments ago for a post not saved yet is never purged', async () => {
    const guest = await newGuest();
    const fresh = await addPhoto({ guest, ageMilliseconds: 0 });
    const photo = await oldPhoto(guest);
    const id = await createPost(guest, [photo]);
    expect((await guestCall(guest, { method: 'DELETE', path: `${POSTS_PATH}/${id}` })).status).toBe(204);
    expect(await isStored(photo)).toBe(false);
    expect(await isStored(fresh)).toBe(true);
  });

  test('the sweep is scoped to the author and the company', async () => {
    const guest = await newGuest();
    const other = await newGuest();
    const othersPhoto = await oldPhoto(other);
    const service = new CommunityImagePurgeService(database);
    expect(await service.purgeUnreferencedImages({ companyId: tenantId, accountId: guest.accountId })).toBe(0);
    expect(await service.purgeUnreferencedImages({ companyId: '00000000-0000-4000-8000-000000000000', accountId: other.accountId })).toBe(0);
    expect(await isStored(othersPhoto)).toBe(true);
    expect(await service.purgeUnreferencedImages({ companyId: tenantId, accountId: other.accountId })).toBe(1);
  });

  async function objectKeyOf(photo: Photo): Promise<string> {
    const [row] = await database.select({ objectKey: productImages.objectKey }).from(productImages).where(eq(productImages.id, photo.key));
    return row?.objectKey ?? '';
  }

  test('the purge also deletes the bucket object of the removed photo', async () => {
    const guest = await newGuest();
    const photo = await oldPhoto(guest);
    const objectKey = await objectKeyOf(photo);
    expect(await getObjectStorage().get(objectKey)).toBeDefined();
    expect(await new CommunityImagePurgeService(database).purgeUnreferencedImages({ companyId: tenantId, accountId: guest.accountId })).toBe(1);
    expect(await getObjectStorage().get(objectKey)).toBeUndefined();
  });

  test('a failed object delete does not fail the purge', async () => {
    const guest = await newGuest();
    await oldPhoto(guest);
    const failing = { ...getObjectStorage(), delete: async () => { throw new Error('bucket down'); } } as never;
    const service = new CommunityImagePurgeService(database, () => new Date(), failing);
    expect(await service.purgeUnreferencedImages({ companyId: tenantId, accountId: guest.accountId })).toBe(1);
  });
});

describe('product image response headers', () => {
  test('the public photo is served with nosniff', async () => {
    const guest = await newGuest();
    const photo = await oldPhoto(guest);
    const response = await context.application.router.handle(new Request(`http://localhost${PRODUCT_IMAGE_PATH}/${photo.key}`), 'purge-reader');
    expect(response?.status).toBe(200);
    expect(response?.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
