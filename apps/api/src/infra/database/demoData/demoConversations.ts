// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Application } from '@/app';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { Database } from '../connection';
import { backdateConversation } from './demoBackdate';
import { DemoChat } from './demoChat';
import { buildDemoCallers } from './demoPeople';
import { DEMO_SCENARIOS, type DemoScenario } from './demoScenarios';
import type { DemoStaff } from './demoStaff';

const logger = createLogger('demo.conversations');

async function backdateIfStarted(params: { readonly database: Database; readonly tenantId: string; readonly chat: DemoChat; readonly scenario: DemoScenario }): Promise<void> {
  const sessionId = await params.chat.sessionId().catch(() => undefined);
  if (!sessionId) return;
  await backdateConversation({ database: params.database, tenantId: params.tenantId, sessionId, hoursAgo: params.scenario.hoursAgo, isRead: params.scenario.isRead });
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
      await scenario.run({ chat, staff: params.staff, now: new Date() });
      created += 1;
    } catch (error: unknown) {
      failed.push(scenario.key);
      logger.warn('demo conversation did not finish', { scenario: scenario.key, error: describeError(error) });
    }
    await backdateIfStarted({ ...params, chat, scenario });
  }
  return { created, skipped, failed };
}
