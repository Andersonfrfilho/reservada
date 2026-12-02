// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isDeepStrictEqual } from 'node:util';

import { normalizeConditions, type SuggestionRuleBody } from '@/modules/suggestions/suggestionRule.schema';
import type { SuggestionRuleView } from '@/modules/suggestions/suggestionRules.service';
import { SUGGESTION_ACTION } from '@/shared/booking/profileSuggestions';

import type { SuggestionRuleFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type DesiredRule = SuggestionRuleFile[number];

function toBody(params: { readonly desired: DesiredRule; readonly addonId: string | null; readonly packageIds: readonly string[] }): SuggestionRuleBody {
  const { desired } = params;
  const { packageNames: _packageNames, ...conditions } = desired.conditions;
  return {
    name: desired.name, conditions: normalizeConditions({ ...conditions, ...(params.packageIds.length > 0 ? { packageIds: [...params.packageIds] } : {}) }),
    actionKind: desired.actionKind, actionRef: desired.actionKind === SUGGESTION_ACTION.ADDON ? params.addonId : null, note: desired.note, showToGuest: desired.showToGuest, isActive: desired.isActive,
  };
}

function isSameRule(current: SuggestionRuleView, body: SuggestionRuleBody): boolean {
  return current.actionKind === body.actionKind && current.actionRef === body.actionRef && current.note === (body.note ?? '') && current.showToGuest === body.showToGuest
    && current.isActive === body.isActive && isDeepStrictEqual(JSON.parse(JSON.stringify(current.conditions)), JSON.parse(JSON.stringify(body.conditions)));
}

// Rules are matched by name and keep the order of the file (priority = position); the add-on and the packages are found by name, after both were synced.
export async function syncSuggestionRules(context: SyncContext): Promise<void> {
  const { suggestionRules, addonsService, packagesService } = context.services;
  const { tenantId } = context;
  const rules = context.pack.suggestionRules;
  if (rules.length === 0) return;
  const existing = tenantId ? await suggestionRules.list(tenantId) : [];
  const addons = tenantId ? await addonsService.list({ tenantId }) : [];
  const packages = tenantId ? await packagesService.list({ tenantId }) : [];
  await inSequence(rules, async (desired) => {
    const addonId = addons.find((item) => item.name === desired.addonName)?.id ?? null;
    const packageIds = (desired.conditions.packageNames ?? []).flatMap((name) => packages.find((item) => item.name === name)?.id ?? []);
    const body = toBody({ desired, addonId, packageIds });
    const current = existing.find((item) => item.name === desired.name);
    // A dry run (or an add-on the pack has not created yet) cannot resolve the reference: counted, not written.
    if (current && isSameRule(current, body)) return tally(context, 'suggestionRules', 'unchanged');
    tally(context, 'suggestionRules', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId || (desired.actionKind === SUGGESTION_ACTION.ADDON && addonId === null)) return;
    const actor = { tenantId, actorId: undefined, ip: undefined };
    if (current) await suggestionRules.update({ ...actor, ruleId: current.id, input: body });
    else await suggestionRules.create({ ...actor, input: body });
  });
}
