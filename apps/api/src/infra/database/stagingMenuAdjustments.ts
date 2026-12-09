// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray } from 'drizzle-orm';

import { MENU_OPTION_ACTION } from '@/modules/bot/shared/menuActions.constant';

import type { Database } from './connection';
import { botMenuOptions } from './schema';

// First menu of the robot in the test (staging) environment: the team call is offered only when the reservation is being finalized,
// the restaurant and the advance order come back later, and the frequent questions (FAQ) return only once the team has reviewed their answers. The menu options are tenant data with no screen in the panel, so this is
// applied at boot, only in staging, and only pauses (idempotent, reversible by turning `isPaused` off in the database).
export const STAGING_PAUSED_MENU_ACTIONS: readonly string[] = [MENU_OPTION_ACTION.HUMAN, MENU_OPTION_ACTION.RESTAURANT_MENU, MENU_OPTION_ACTION.ADVANCE_ORDER, MENU_OPTION_ACTION.FAQ];

export async function pauseStagingMenuOptions(params: { readonly database: Database; readonly tenantId: string }): Promise<number> {
  const paused = await params.database.update(botMenuOptions).set({ isPaused: true })
    .where(and(eq(botMenuOptions.tenantId, params.tenantId), inArray(botMenuOptions.action, [...STAGING_PAUSED_MENU_ACTIONS]), eq(botMenuOptions.isPaused, false)))
    .returning({ id: botMenuOptions.id });
  return paused.length;
}
