// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isDeepStrictEqual } from 'node:util';

import { STAY_RULE_KIND, type StayRuleBody } from '@/modules/stayRules/stayRule.schema';
import { ValidationError } from '@/shared/errors/AppError';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

import { inSequence, tally, type EntityKind, type SyncContext } from './tenantPack.types';

type Existing = { readonly id: string } & Record<string, unknown>;

function sameFields(current: Existing, body: Record<string, unknown>): boolean {
  return Object.entries(body).every(([key, value]) => isDeepStrictEqual(JSON.parse(JSON.stringify(current[key] ?? null)), JSON.parse(JSON.stringify(value ?? null))));
}

async function apply(params: { readonly context: SyncContext; readonly entity: EntityKind; readonly current: Existing | undefined; readonly rule: StayRuleBody }): Promise<void> {
  const { context, current, rule } = params;
  if (current && sameFields(current, rule.body)) return tally(context, params.entity, 'unchanged');
  tally(context, params.entity, current ? 'updated' : 'created');
  if (context.isDryRun || !context.tenantId) return;
  await context.services.stayRules.save({ tenantId: context.tenantId, actorId: undefined, ip: undefined, ruleId: current?.id, rule });
}

function idsOfNames(params: { readonly names: readonly string[]; readonly packages: readonly { readonly id: string; readonly name: string }[]; readonly owner: string }): string[] {
  return params.names.map((name) => {
    const found = params.packages.find((item) => item.name === name);
    if (!found) throw new ValidationError(`${params.owner}: pacote "${name}" não existe no pacote da empresa`);
    return found.id;
  });
}

// Seasons by name, staff days off by label, blocked dates by label + first day; rules missing from the pack are left alone
// (the panel owns them). Runs after the packages, whose names the rules use. A dry run resolves no package ids.
export async function syncStayRules(context: SyncContext): Promise<void> {
  const { seasons, staffDaysOff, blockedDates } = context.pack.tenant;
  if (seasons.length + staffDaysOff.length + blockedDates.length === 0) return;
  const { tenantId } = context;
  const calendar: StayCalendar = tenantId ? await context.services.stayRules.calendar(tenantId) : { seasons: [], daysOff: [], blockedDates: [] };
  const packages = tenantId ? await context.services.packagesService.list({ tenantId }) : [];
  const resolve = (names: readonly string[], owner: string): string[] => (tenantId ? idsOfNames({ names, packages, owner }) : []);
  await inSequence(seasons, async ({ packageNames, body }) => {
    const current = calendar.seasons.find((item) => item.name === body.name);
    await apply({ context, entity: 'seasons', current, rule: { kind: STAY_RULE_KIND.SEASON, body: { ...body, packageIds: resolve(packageNames, body.name) } } });
  });
  await inSequence(staffDaysOff, async (body) => {
    await apply({ context, entity: 'staffDaysOff', current: calendar.daysOff.find((item) => item.label === body.label), rule: { kind: STAY_RULE_KIND.DAY_OFF, body } });
  });
  await inSequence(blockedDates, async ({ packageNames, body }) => {
    const current = calendar.blockedDates.find((item) => item.label === body.label && item.startsOn === body.startsOn);
    await apply({ context, entity: 'blockedDates', current, rule: { kind: STAY_RULE_KIND.BLOCKED_DATE, body: { ...body, packageIds: resolve(packageNames, body.label) } } });
  });
}
