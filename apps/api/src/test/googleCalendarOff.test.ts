// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(90_000);
let context: TestContext;
let token = '';

beforeAll(async () => {
  context = await createTestContext();
  token = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => context.stop());

test('without credentials the integration is off: the button is hidden and nothing can connect', async () => {
  const state = dataOf<{ isAvailable: boolean; connection: unknown }>((await context.request({ method: 'GET', path: '/v1/me/google-calendar', token })).body);
  expect(state).toMatchObject({ isAvailable: false, connection: null });
  expect((await context.request({ method: 'POST', path: '/v1/me/google-calendar/connect', token })).status).toBe(404);
  expect((await context.request({ method: 'GET', path: '/v1/google-calendar/oauth/callback?code=x&state=y' })).headers.get('location')).toEndWith('google=erro');
  expect(await context.application.googleCalendarWorker.processNext()).toBe(false);
});
