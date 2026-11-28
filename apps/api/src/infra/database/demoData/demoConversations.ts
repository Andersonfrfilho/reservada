// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import type { Application } from '@/app';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { Database } from '../connection';
import { MILLISECONDS_PER_DAY } from './demoData.constant';
import { backdateConversation } from './demoBackdate';
import { DemoChat } from './demoChat';
import { buildDemoCallers } from './demoPeople';
import { DEMO_SCENARIOS, type DemoScenario, type LodgingPlan } from './demoScenarios';
import { findDemoStay } from './demoStays';
import type { DemoStaff } from './demoStaff';

const logger = createLogger('demo.conversations');

async function backdateIfStarted(params: { readonly database: Database; readonly tenantId: string; readonly chat: DemoChat; readonly scenario: DemoScenario }): Promise<void> {
  const sessionId = await params.chat.sessionId().catch(() => undefined);
  if (!sessionId) return;
  await backdateConversation({ database: params.database, tenantId: params.tenantId, sessionId, hoursAgo: params.scenario.hoursAgo, isRead: params.scenario.isRead });
}

const PLAN_FIRST_DAY = 25;

// The first lodging package, and a stay it accepts that the bot will offer (its units free on those days).
async function planLodging(params: { readonly application: Application; readonly database: Database; readonly tenantId: string; readonly now: Date }): Promise<LodgingPlan | undefined> {
  const { reservationsService } = params.application.services;
  const packagesService = new PackagesService(createReservadaCatalogModule(params.database));
  const [item] = await packagesService.list({ tenantId: params.tenantId, onlyActive: true, category: 'lodging' });
  if (!item) return undefined;
  const startIso = new Date(params.now.getTime() + PLAN_FIRST_DAY * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
  const stay = await findDemoStay({ reservationsService, tenantId: params.tenantId, item, kind: 'lodging', startIso, direction: 1, index: 0, mustBeFree: true, calendar: await loadStayCalendar({ executor: params.database, tenantId: params.tenantId }) });
  return { packageId: item.id, stay };
}

export type DemoConversationsResult = { readonly created: number; readonly skipped: readonly string[]; readonly failed: readonly string[] };

// Drives each scenario through the simulator's inbound path (the real bot answers), then moves it to its place in the last days.
export async function seedDemoConversations(params: {
  readonly application: Application;
  readonly database: Database;
  readonly tenantId: string;
  readonly staff: DemoStaff | undefined;
}): Promise<DemoConversationsResult> {
  const callers = buildDemoCallers();
  const lodgingPlan = await planLodging({ application: params.application, database: params.database, tenantId: params.tenantId, now: new Date() });
  const skipped: string[] = [];
  const failed: string[] = [];
  let created = 0;
  for (const [index, scenario] of DEMO_SCENARIOS.entries()) {
    const person = callers[index];
    if (!person) break;
    if (scenario.needsStaff && !params.staff) {
      skipped.push(scenario.key);
      continue;
    }
    const chat = new DemoChat({ application: params.application, tenantId: params.tenantId, person });
    try {
      await scenario.run({ chat, staff: params.staff, now: new Date(), lodgingPlan });
      created += 1;
    } catch (error: unknown) {
      failed.push(scenario.key);
      logger.warn('demo conversation did not finish', { scenario: scenario.key, error: describeError(error) });
    }
    await backdateIfStarted({ ...params, chat, scenario });
  }
  return { created, skipped, failed };
}
