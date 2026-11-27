// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { EXAMPLE_TENANT_PACK_DIRECTORY } from '@/infra/database/seed';
import { FLOW_KEY } from '@/modules/whatsapp/starterFlows';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

// A company imported after the API booted has no flows yet: the import seeds them, and the first message does when the import ran elsewhere.
const LATE_SLUG = 'empresa-tardia';

setDefaultTimeout(30_000);

let context: TestContext | undefined;
let packDirectory = '';

async function bootBeforeCompanyExists(): Promise<TestContext> {
  context = await createTestContext({ environmentOverride: { DEFAULT_TENANT_SLUG: LATE_SLUG } });
  packDirectory = await mkdtemp(join(tmpdir(), 'late-pack-'));
  await cp(EXAMPLE_TENANT_PACK_DIRECTORY, packDirectory, { recursive: true });
  const tenantFile = join(packDirectory, 'tenant.json');
  await writeFile(tenantFile, (await readFile(tenantFile, 'utf8')).replace(`"${environment.DEFAULT_TENANT_SLUG}"`, `"${LATE_SLUG}"`));
  return context;
}

async function firstGreeting(opened: TestContext): Promise<SentMessage[]> {
  const chat = createChatOpener({ getContext: () => opened, phonePrefix: '55009920' })();
  return chat.text('oi');
}

function expectWelcomeAndMenu(reply: readonly SentMessage[]): void {
  expect(bodiesOf(reply)).toContain('Que alegria receber você');
  expect(reply.some((message) => optionIdsOf(message).length > 0)).toBe(true);
}

afterEach(async () => {
  await context?.stop();
  context = undefined;
  if (packDirectory) await rm(packDirectory, { recursive: true, force: true });
});

describe('company imported after boot', () => {
  test('import seeds the flows: the first "oi" gets the welcome and the menu', async () => {
    const booted = await bootBeforeCompanyExists();
    const importer = await createTenantPackImporter({ database, environment: { ...environment, DEFAULT_TENANT_SLUG: LATE_SLUG }, seedBotFlows: booted.application.seedBotFlows });
    await importer.import({ directory: packDirectory, isDryRun: false });
    const tenant = await booted.application.services.tenantsService.findBySlug(LATE_SLUG);
    expect(await booted.application.whatsapp.module.flows?.get.execute({ companyId: tenant.id, key: FLOW_KEY.MAIN })).toBeTruthy();
    expectWelcomeAndMenu(await firstGreeting(booted));
  }, HOOK_TIMEOUT_MILLISECONDS);

  test('import done elsewhere (no seed): the first inbound creates the flows', async () => {
    const booted = await bootBeforeCompanyExists();
    const importer = await createTenantPackImporter({ database, environment: { ...environment, DEFAULT_TENANT_SLUG: LATE_SLUG } });
    await importer.import({ directory: packDirectory, isDryRun: false });
    const reply = await firstGreeting(booted);
    expectWelcomeAndMenu(reply);
  }, HOOK_TIMEOUT_MILLISECONDS);
});
