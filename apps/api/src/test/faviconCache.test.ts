// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { FAVICON_CACHE_TTL_MS, TenantFaviconCache } from '@/infra/http/tenantFaviconCache';
import { BrandService } from '@/modules/media/brand.service';
import { DatabaseTenantMediaStore, type TenantMedia } from '@/modules/media/tenantMedia.store';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildPng } from './imageFixtures';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const ICON_A: TenantMedia = { mime: 'image/png', bytes: Buffer.from(buildPng({ width: 8, height: 8 })) };
const ICON_B: TenantMedia = { mime: 'image/png', bytes: Buffer.from(buildPng({ width: 9, height: 9 })) };

describe('TenantFaviconCache', () => {
  function build(initial: TenantMedia | undefined) {
    const state = { clock: 1_000, calls: 0, current: initial };
    const cache = new TenantFaviconCache(async () => { state.calls += 1; return state.current; }, () => state.clock);
    return { state, cache };
  }

  test('loads once and serves from memory for 60 s, then reloads', async () => {
    const { state, cache } = build(ICON_A);
    expect(await cache.get()).toBe(ICON_A);
    state.current = ICON_B;
    state.clock += FAVICON_CACHE_TTL_MS - 1;
    expect(await cache.get()).toBe(ICON_A);
    expect(state.calls).toBe(1);
    state.clock += 1;
    expect(await cache.get()).toBe(ICON_B);
    expect(state.calls).toBe(2);
  });

  test('also remembers that the company has no favicon', async () => {
    const { state, cache } = build(undefined);
    expect(await cache.get()).toBeUndefined();
    expect(await cache.get()).toBeUndefined();
    expect(state.calls).toBe(1);
  });

  test('invalidate drops the copy right away', async () => {
    const { state, cache } = build(ICON_A);
    await cache.get();
    state.current = ICON_B;
    cache.invalidate();
    expect(await cache.get()).toBe(ICON_B);
  });

  test('a change that lands while a load is in flight is not overwritten by the stale value', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let current: TenantMedia = ICON_A;
    const cache = new TenantFaviconCache(async () => { const seen = current; await gate; return seen; });
    const pending = cache.get();
    current = ICON_B;
    cache.invalidate();
    release();
    expect(await pending).toBe(ICON_A);
    const second = new TenantFaviconCache(async () => current);
    expect(await second.get()).toBe(ICON_B);
    expect(await cache.get()).toBe(ICON_B);
  });
});

describe('BrandService drops the favicon copy only when the favicon slot changes', () => {
  let context: TestContext;
  beforeAll(async () => { context = await createTestContext(); }, HOOK_TIMEOUT_MILLISECONDS);
  afterAll(async () => { await context.stop(); });

  test('replace and clear of favicon call the listener; logo does not', async () => {
    const tenantsService = new TenantsService(database);
    const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
    const [owner] = await context.application.services.staffUsersService.list(tenant.id);
    const actor = { tenantId: tenant.id, actorId: owner?.id ?? '', ip: 'test' };
    let calls = 0;
    const service = new BrandService(tenantsService, new DatabaseTenantMediaStore(database), () => { calls += 1; });
    await service.replace({ ...actor, slot: 'logo', bytes: ICON_A.bytes });
    expect(calls).toBe(0);
    await service.replace({ ...actor, slot: 'favicon', bytes: ICON_B.bytes });
    expect(calls).toBe(1);
    await service.clear({ ...actor, slot: 'favicon' });
    expect(calls).toBe(2);
    await service.clear({ ...actor, slot: 'logo' });
    expect(calls).toBe(2);
  });
});

describe('ETag of the favicon response', () => {
  function handler(tenantFavicon: TenantMedia | undefined) {
    return createStaticHandler({ repositoryRoot: '/nonexistent', isProduction: true, loadTenantFavicon: async () => tenantFavicon });
  }
  const ask = (tenantFavicon: TenantMedia, headers: Record<string, string> = {}) => handler(tenantFavicon)(new Request('http://localhost/reservas/favicon.svg', { headers }));

  test('carries a stable ETag, answers 304 to If-None-Match and changes with the icon', async () => {
    const first = await ask(ICON_A);
    const tag = first?.headers.get('etag') ?? '';
    expect(tag).toMatch(/^"[0-9a-f]{32}"$/);
    expect((await ask(ICON_A))?.headers.get('etag')).toBe(tag);
    const revalidated = await ask(ICON_A, { 'if-none-match': tag });
    expect(revalidated?.status).toBe(304);
    expect(await revalidated?.text()).toBe('');
    expect(revalidated?.headers.get('x-content-type-options')).toBe('nosniff');
    const changed = await ask(ICON_B, { 'if-none-match': tag });
    expect(changed?.status).toBe(200);
    expect(changed?.headers.get('etag')).not.toBe(tag);
  });
});
