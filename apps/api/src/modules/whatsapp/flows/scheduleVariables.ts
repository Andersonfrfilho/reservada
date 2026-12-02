// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { tenants } from '@/infra/database/schema';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { buildScheduleVariables } from '@/modules/bot/shared/businessHoursSummary';

import type { BotFlowServices } from './botFlow.types';

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

// Text kept in the flow context (FAQ answer, sticker captions…) is not interpolated again by the runner, so actions fill the schedule variables here.
export async function fillScheduleVariables(params: { readonly services: Pick<BotFlowServices, 'database' | 'now'>; readonly tenantId: string; readonly text: string }): Promise<string> {
  if (!params.text.includes('{{')) return params.text;
  const [tenant] = await params.services.database.select().from(tenants).where(eq(tenants.id, params.tenantId));
  if (!tenant) return params.text;
  const variables: Record<string, string> = buildScheduleVariables({ locale: currentBotLocale(), timezone: tenant.timezone, entries: tenant.businessHours, exceptions: tenant.businessExceptions, now: params.services.now() });
  return params.text.replace(PLACEHOLDER_PATTERN, (placeholder, name: string) => variables[name] ?? placeholder);
}
