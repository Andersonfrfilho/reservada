// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservationAddons, reservationCompanions, reservations, suggestionRules } from '@/infra/database/schema';
import type { AddonsService } from '@/modules/catalog/addons.service';
import type { CampaignSiteService, SuggestedCampaign } from '@/modules/campaigns/campaignSite.service';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { describeAddonPrice, isAddonApplicable, type AddonView } from '@/shared/booking/addons';
import {
  matchSuggestionRules, SUGGESTION_ACTION, type SuggestionAction, type SuggestionConditions, type SuggestionProfile, type SuggestionReservationKind, type SuggestionRule,
} from '@/shared/booking/profileSuggestions';
import type { Gender, OccasionKind } from '@/shared/booking/welcome';

import { normalizeConditions, type SuggestionRuleBody } from './suggestionRule.schema';

export type SuggestionRuleView = SuggestionRule & { readonly actionLabel: string | null; readonly isActionAvailable: boolean };

export type SuggestedAddon = { readonly id: string; readonly name: string; readonly description: string; readonly priceLabel: string; readonly priceCents: number | null; readonly isChosen: boolean;
  // False when the add-on's own rules (occasion, package, category) do not fit this reservation: it cannot be added from here.
  readonly isApplicable: boolean;
};

// One matched rule as the screens show it. `reasons` and `ruleName` are staff-only (an age, a sign or the rule's own name never reach the guest).
export type SuggestionView = {
  readonly ruleId: string;
  readonly actionKind: SuggestionAction;
  readonly ruleName?: string;
  readonly reasons?: readonly string[];
  readonly note?: string;
  readonly addon?: SuggestedAddon;
  readonly coupon?: Pick<SuggestedCampaign, 'id' | 'title' | 'text' | 'discountLabel' | 'code'>;
};

export type SuggestionAudience = 'staff' | 'guest';
// The pack import has no staff actor: the trail then records the system.
type ActorContext = { readonly tenantId: string; readonly actorId: string | undefined; readonly ip: string | undefined };

function toRule(row: typeof suggestionRules.$inferSelect): SuggestionRule {
  return {
    id: row.id, name: row.name, conditions: row.conditions as SuggestionConditions, actionKind: row.actionKind as SuggestionAction, actionRef: row.actionRef,
    note: row.note, showToGuest: row.showToGuest, priority: row.priority, isActive: row.isActive,
  };
}

function toProfile(params: { readonly row: typeof reservations.$inferSelect; readonly companions: readonly { birthDate: string | null; gender: string | null }[] }): SuggestionProfile {
  const { row } = params;
  return {
    kind: row.kind as SuggestionReservationKind, packageId: row.packageId, checkIn: row.checkIn, checkOut: row.checkOut, adults: row.adults, children: row.children,
    childrenAges: row.childrenAges, occasionKind: row.occasionKind as OccasionKind | null, booker: { birthDate: row.bookerBirthDate, gender: row.bookerGender as Gender | null },
    companions: params.companions.map((person) => ({ birthDate: person.birthDate, gender: person.gender as Gender | null })),
  };
}

// "If the guest looks like X, suggest Y": the owner's rules, matched by the pure `matchSuggestionRules`.
export class SuggestionRulesService {
  constructor(
    private readonly database: Database,
    private readonly addons: Pick<AddonsService, 'list'>,
    private readonly campaigns: Pick<CampaignSiteService, 'describeForSuggestion'>,
  ) {}

  async list(tenantId: string): Promise<SuggestionRuleView[]> {
    const rules = await this.rulesOf(tenantId);
    const addons = await this.addons.list({ tenantId });
    return Promise.all(rules.map(async (rule) => {
      if (rule.actionKind === SUGGESTION_ACTION.ADDON) {
        const addon = addons.find((candidate) => candidate.id === rule.actionRef);
        return { ...rule, actionLabel: addon?.name ?? null, isActionAvailable: addon !== undefined && !addon.isPaused };
      }
      if (rule.actionKind === SUGGESTION_ACTION.COUPON && rule.actionRef) {
        const campaign = await this.campaigns.describeForSuggestion({ tenantId, campaignId: rule.actionRef });
        return { ...rule, actionLabel: campaign?.title ?? null, isActionAvailable: campaign?.isActive === true };
      }
      return { ...rule, actionLabel: null, isActionAvailable: true };
    }));
  }

  async create(params: ActorContext & { readonly input: SuggestionRuleBody }): Promise<SuggestionRuleView[]> {
    await this.assertActionExists(params);
    const existing = await this.rulesOf(params.tenantId);
    const priority = existing.reduce((highest, rule) => Math.max(highest, rule.priority), -1) + 1;
    const [created] = await this.database.insert(suggestionRules).values({ tenantId: params.tenantId, ...this.columnsOf(params.input), priority }).returning();
    await this.audit({ ...params, targetId: created?.id, change: 'created' });
    return this.list(params.tenantId);
  }

  async update(params: ActorContext & { readonly ruleId: string; readonly input: SuggestionRuleBody }): Promise<SuggestionRuleView[]> {
    await this.assertActionExists(params);
    const updated = await this.database.update(suggestionRules).set({ ...this.columnsOf(params.input), updatedAt: new Date() })
      .where(and(eq(suggestionRules.id, params.ruleId), eq(suggestionRules.tenantId, params.tenantId))).returning({ id: suggestionRules.id });
    if (updated.length === 0) throw new NotFoundError('Regra');
    await this.audit({ ...params, targetId: params.ruleId, change: 'updated' });
    return this.list(params.tenantId);
  }

  async remove(params: ActorContext & { readonly ruleId: string }): Promise<SuggestionRuleView[]> {
    const removed = await this.database.delete(suggestionRules).where(and(eq(suggestionRules.id, params.ruleId), eq(suggestionRules.tenantId, params.tenantId))).returning({ id: suggestionRules.id });
    if (removed.length === 0) throw new NotFoundError('Regra');
    await this.audit({ ...params, targetId: params.ruleId, change: 'removed' });
    return this.list(params.tenantId);
  }

  // The ids in the order the owner wants; priority = position. Ids of other companies never match (the tenant is in the filter).
  async reorder(params: ActorContext & { readonly ids: readonly string[] }): Promise<SuggestionRuleView[]> {
    await this.database.transaction(async (transaction) => {
      for (const [position, id] of params.ids.entries()) {
        await transaction.update(suggestionRules).set({ priority: position }).where(and(eq(suggestionRules.id, id), eq(suggestionRules.tenantId, params.tenantId)));
      }
    });
    await this.audit({ ...params, change: 'reordered' });
    return this.list(params.tenantId);
  }

  async forReservation(params: { readonly tenantId: string; readonly reservationId: string; readonly audience: SuggestionAudience }): Promise<SuggestionView[]> {
    const [row] = await this.database.select().from(reservations).where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId))).limit(1);
    if (!row) throw new NotFoundError('Reserva');
    const companions = await this.database.select({ birthDate: reservationCompanions.birthDate, gender: reservationCompanions.gender }).from(reservationCompanions)
      .where(eq(reservationCompanions.reservationId, row.id));
    const chosen = await this.database.select({ productId: reservationAddons.productId }).from(reservationAddons).where(eq(reservationAddons.reservationId, row.id));
    return this.suggest({ tenantId: params.tenantId, audience: params.audience, profile: toProfile({ row, companions }), chosenAddonIds: new Set(chosen.map((item) => item.productId)) });
  }

  // The guest's own booking: nothing without the opt-in (revoked = empty), and only what the owner allowed the guest to see.
  async forGuestReservation(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<SuggestionView[]> {
    const [row] = await this.database.select({ id: reservations.id, offersConsentAt: reservations.offersConsentAt }).from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(reservations.code, params.reservationCode),
    )).limit(1);
    if (!row) throw new NotFoundError('Reserva');
    if (row.offersConsentAt === null) return [];
    return this.forReservation({ tenantId: params.tenantId, reservationId: row.id, audience: 'guest' });
  }

  // The booking form's draft (nothing stored): guest-visible rules only.
  async forDraft(params: { readonly tenantId: string; readonly profile: SuggestionProfile }): Promise<SuggestionView[]> {
    return this.suggest({ tenantId: params.tenantId, audience: 'guest', profile: params.profile, chosenAddonIds: new Set() });
  }

  private async suggest(params: { readonly tenantId: string; readonly audience: SuggestionAudience; readonly profile: SuggestionProfile; readonly chosenAddonIds: ReadonlySet<string> }): Promise<SuggestionView[]> {
    const isGuest = params.audience === 'guest';
    const matched = matchSuggestionRules({ rules: await this.rulesOf(params.tenantId), profile: params.profile, onlyGuestVisible: isGuest })
      .filter((item) => !isGuest || item.rule.actionKind !== SUGGESTION_ACTION.NOTE);
    if (matched.length === 0) return [];
    const addons = matched.some((item) => item.rule.actionKind === SUGGESTION_ACTION.ADDON) ? await this.addons.list({ tenantId: params.tenantId }) : [];
    const views = await Promise.all(matched.map(async ({ rule, reasons }): Promise<SuggestionView | undefined> => {
      const staffOnly = isGuest ? {} : { ruleName: rule.name, reasons };
      if (rule.actionKind === SUGGESTION_ACTION.NOTE) return { ruleId: rule.id, actionKind: rule.actionKind, note: rule.note, ...staffOnly };
      if (rule.actionKind === SUGGESTION_ACTION.ADDON) {
        const addon = addons.find((candidate) => candidate.id === rule.actionRef);
        if (!addon) return undefined;
        const target = { category: params.profile.kind, packageId: params.profile.packageId, occasionKind: params.profile.occasionKind };
        const isApplicable = isAddonApplicable(addon, target);
        if (isGuest && !isApplicable) return undefined;
        return { ruleId: rule.id, actionKind: rule.actionKind, addon: toSuggestedAddon({ addon, isChosen: params.chosenAddonIds.has(addon.id), isApplicable }), ...staffOnly };
      }
      const campaign = rule.actionRef ? await this.campaigns.describeForSuggestion({ tenantId: params.tenantId, campaignId: rule.actionRef }) : undefined;
      if (!campaign || (isGuest && !campaign.isActive)) return undefined;
      const { id, title, text, discountLabel, code } = campaign;
      return { ruleId: rule.id, actionKind: rule.actionKind, coupon: { id, title, text, discountLabel, code }, ...staffOnly };
    }));
    return views.filter((view): view is SuggestionView => view !== undefined);
  }

  private async rulesOf(tenantId: string): Promise<SuggestionRule[]> {
    const rows = await this.database.select().from(suggestionRules).where(eq(suggestionRules.tenantId, tenantId)).orderBy(asc(suggestionRules.priority), asc(suggestionRules.name));
    return rows.map(toRule);
  }

  private columnsOf(input: SuggestionRuleBody) {
    return {
      name: input.name, conditions: normalizeConditions(input.conditions), actionKind: input.actionKind, actionRef: input.actionKind === SUGGESTION_ACTION.NOTE ? null : input.actionRef,
      note: input.actionKind === SUGGESTION_ACTION.NOTE ? input.note : '', showToGuest: input.showToGuest, isActive: input.isActive,
    };
  }

  private async assertActionExists(params: { readonly tenantId: string; readonly input: SuggestionRuleBody }): Promise<void> {
    const { input } = params;
    if (input.actionKind === SUGGESTION_ACTION.ADDON) {
      const addons = await this.addons.list({ tenantId: params.tenantId });
      if (!addons.some((addon) => addon.id === input.actionRef)) throw new ValidationError('Esse opcional não existe', { field: 'actionRef' });
    }
    if (input.actionKind === SUGGESTION_ACTION.COUPON && input.actionRef) {
      const campaign = await this.campaigns.describeForSuggestion({ tenantId: params.tenantId, campaignId: input.actionRef });
      if (!campaign) throw new ValidationError('Essa campanha não existe', { field: 'actionRef' });
    }
  }

  // The trail says what changed, never the rule's text or conditions (they can describe who a guest is).
  private async audit(params: ActorContext & { readonly targetId?: string | undefined; readonly change: string }): Promise<void> {
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, actorKind: params.actorId ? AUDIT_ACTOR.STAFF : AUDIT_ACTOR.SYSTEM, ip: params.ip, action: AUDIT_ACTION.SUGGESTION_RULE_CHANGED,
      targetKind: 'suggestion_rule', targetId: params.targetId, metadata: { change: params.change },
    });
  }
}

function toSuggestedAddon(params: { readonly addon: AddonView; readonly isChosen: boolean; readonly isApplicable: boolean }): SuggestedAddon {
  const { addon } = params;
  return { id: addon.id, name: addon.name, description: addon.description, priceLabel: describeAddonPrice(addon), priceCents: addon.priceCents, isChosen: params.isChosen, isApplicable: params.isApplicable };
}
