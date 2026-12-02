// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { CommunityAuthorPort } from '@adatechnology/content-contracts';
import type { ModuleRouteTable } from '@adatechnology/module-http';

import { database } from '@/infra/database/connection';
import { applyCommunityGuards } from '@/modules/content/communityGuards';
import { AUTHORING_PER_IP_LIMIT } from '@/modules/content/communityRateLimit.constant';
import { memoizeAuthorPerRequest } from '@/modules/content/communityRequestAuthor';

function countingAuthor(): { readonly port: CommunityAuthorPort; readonly resolveCalls: () => number } {
  let calls = 0;
  const port: CommunityAuthorPort = {
    resolveAuthor: async () => { calls += 1; return { companyId: 'company', accountId: 'account', defaultDisplayName: 'A' }; },
    checkEligibility: async () => ({ eligible: true }),
  };
  return { port, resolveCalls: () => calls };
}

describe('memoizeAuthorPerRequest', () => {
  test('resolves the session once per headers object and again for the next request', async () => {
    const { port, resolveCalls } = countingAuthor();
    const memoized = memoizeAuthorPerRequest(port);
    const headers = { cookie: 'a' };
    const [first, second] = await Promise.all([memoized.resolveAuthor({ headers }), memoized.resolveAuthor({ headers })]);
    expect(first).toBe(second);
    expect(resolveCalls()).toBe(1);
    await memoized.resolveAuthor({ headers: { cookie: 'a' } });
    expect(resolveCalls()).toBe(2);
  });

  test('keeps an unauthenticated answer for the request too', async () => {
    let calls = 0;
    const memoized = memoizeAuthorPerRequest({ resolveAuthor: async () => { calls += 1; return undefined; }, checkEligibility: async () => ({ eligible: false }) });
    const headers = {};
    expect(await memoized.resolveAuthor({ headers })).toBeUndefined();
    expect(await memoized.resolveAuthor({ headers })).toBeUndefined();
    expect(calls).toBe(1);
  });
});

describe('applyCommunityGuards order', () => {
  const route = { method: 'PATCH', path: '/community/posts/:id', scope: 'public', operationId: 'updateOwnCommunityPost', summary: '', handler: async () => ({ kind: 'json', status: 200, body: {} }) } as never;
  const send = (routes: ModuleRouteTable, ip: string) => routes[0]!.handler({ ip, headers: {}, params: { id: 'post' } } as never) as Promise<{ status: number }>;

  test('a throttled request costs no author lookup and no post read', async () => {
    const { port, resolveCalls } = countingAuthor();
    let postReads = 0;
    const routes = applyCommunityGuards({
      routes: [route], database, communityAuthor: port,
      loadPost: async () => { postReads += 1; throw new Error('not found'); },
    });
    for (let call = 0; call < AUTHORING_PER_IP_LIMIT.limit; call += 1) await send(routes, 'guards-ip');
    const lookupsBefore = resolveCalls();
    const readsBefore = postReads;
    expect((await send(routes, 'guards-ip')).status).toBe(429);
    expect(resolveCalls()).toBe(lookupsBefore);
    expect(postReads).toBe(readsBefore);
  });
});
