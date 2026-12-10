// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { users } from '@adatechnology/user-module/schema';
import { and, desc, eq, gte, inArray, isNotNull, lte, ne, or } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, blockedDates, bookingSeasons, reservations, staffDaysOff } from '@/infra/database/schema';
import { DATE_HOLDING_STATUSES } from '@/modules/reservations/reservation.types';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { resolveStayPeriod } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

import { loadStayCalendar, toBlockedDate, toDayOff, toSeason } from './stayCalendar.repository';
import { STAY_RULE_KIND, type StayRuleBody, type StayRuleKind } from './stayRule.schema';
import { stayTargetOf } from './stayTarget';

// The pack import has no staff actor: the trail then records the system.
type ActorContext = { readonly tenantId: string; readonly actorId: string | undefined; readonly ip: string | undefined };

export type StayConflict = {
  readonly reservationId: string; readonly code: string; readonly packageName: string; readonly checkIn: string; readonly checkOut: string | null; readonly reason: string;
};
export type StayHistoryEntry = { readonly id: string; readonly actorName: string | null; readonly createdAt: string; readonly metadata: unknown };
export type CalendarReservation = { readonly id: string; readonly code: string; readonly kind: string; readonly packageId: string | null; readonly packageName: string | null; readonly checkIn: string; readonly checkOut: string | null };

const TABLE_OF = { [STAY_RULE_KIND.SEASON]: bookingSeasons, [STAY_RULE_KIND.DAY_OFF]: staffDaysOff, [STAY_RULE_KIND.BLOCKED_DATE]: blockedDates } as const;
const HISTORY_LIMIT = 50;

function itemOf(params: { readonly calendar: StayCalendar; readonly kind: StayRuleKind; readonly ruleId: string }): unknown {
  const list = params.kind === STAY_RULE_KIND.SEASON ? params.calendar.seasons : params.kind === STAY_RULE_KIND.DAY_OFF ? params.calendar.daysOff : params.calendar.blockedDates;
  return list.find((item) => item.id === params.ruleId);
}

// The calendar as it would be with this rule saved (replacing `ruleId` when editing, removed when `rule` is undefined).
export function withRule(params: { readonly calendar: StayCalendar; readonly ruleId: string | undefined; readonly rule: StayRuleBody | undefined; readonly removedKind?: StayRuleKind }): StayCalendar {
  const { calendar, ruleId, rule } = params;
  const id = ruleId ?? 'proposed';
  const keep = <TItem extends { readonly id: string }>(items: readonly TItem[], kind: StayRuleKind): TItem[] =>
    items.filter((item) => !(item.id === ruleId && (rule?.kind ?? params.removedKind) === kind));
  const seasons = keep(calendar.seasons, STAY_RULE_KIND.SEASON);
  const daysOff = keep(calendar.daysOff, STAY_RULE_KIND.DAY_OFF);
  const blocked = keep(calendar.blockedDates, STAY_RULE_KIND.BLOCKED_DATE);
  if (rule?.kind === STAY_RULE_KIND.SEASON) seasons.push({ id, ...rule.body });
  if (rule?.kind === STAY_RULE_KIND.DAY_OFF) daysOff.push({ id, ...rule.body });
  if (rule?.kind === STAY_RULE_KIND.BLOCKED_DATE) blocked.push({ id, ...rule.body });
  return { seasons, daysOff, blockedDates: blocked };
}

// Seasons, staff days off and blocked dates of a company (panel "Calendário e temporadas"), with the audit trail of every change.
export class StayRulesService {
  constructor(
    private readonly database: Database,
    private readonly packages: Pick<PackagesService, 'list'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  calendar(tenantId: string): Promise<StayCalendar> {
    return loadStayCalendar({ executor: this.database, tenantId });
  }

  async save(params: ActorContext & { readonly ruleId?: string | undefined; readonly rule: StayRuleBody }): Promise<StayCalendar> {
    const { tenantId, rule } = params;
    const table = TABLE_OF[rule.kind];
    const before = params.ruleId ? itemOf({ calendar: await this.calendar(tenantId), kind: rule.kind, ruleId: params.ruleId }) : undefined;
    if (params.ruleId && before === undefined) throw new NotFoundError('Regra');
    const values = { ...rule.body, tenantId, updatedAt: new Date() };
    const [saved] = params.ruleId
      ? await this.database.update(table).set(values).where(and(eq(table.id, params.ruleId), eq(table.tenantId, tenantId))).returning()
      : await this.database.insert(table).values(values).returning();
    const after = saved ? this.toItem({ kind: rule.kind, row: saved }) : undefined;
    await this.audit({ ...params, kind: rule.kind, targetId: saved?.id, change: params.ruleId ? 'updated' : 'created', before, after });
    return this.calendar(tenantId);
  }

  async remove(params: ActorContext & { readonly kind: StayRuleKind; readonly ruleId: string }): Promise<StayCalendar> {
    const table = TABLE_OF[params.kind];
    const before = itemOf({ calendar: await this.calendar(params.tenantId), kind: params.kind, ruleId: params.ruleId });
    if (before === undefined) throw new NotFoundError('Regra');
    await this.database.delete(table).where(and(eq(table.id, params.ruleId), eq(table.tenantId, params.tenantId)));
    await this.audit({ ...params, targetId: params.ruleId, change: 'removed', before, after: undefined });
    return this.calendar(params.tenantId);
  }

  // Confirmed reservations from today on that the calendar would now refuse (or whose fixed length would change), and fine before.
  async conflicts(params: { readonly tenantId: string; readonly ruleId?: string | undefined; readonly rule: StayRuleBody | undefined; readonly removedKind?: StayRuleKind }): Promise<StayConflict[]> {
    const current = await this.calendar(params.tenantId);
    const proposed = withRule({ calendar: current, ruleId: params.ruleId, rule: params.rule, ...(params.removedKind ? { removedKind: params.removedKind } : {}) });
    const today = this.now().toISOString().slice(0, 10);
    const [rows, items] = await Promise.all([
      this.database.select().from(reservations).where(and(
        eq(reservations.tenantId, params.tenantId), inArray(reservations.status, [...DATE_HOLDING_STATUSES]), isNotNull(reservations.packageId), ne(reservations.kind, 'restaurant'),
        or(gte(reservations.checkIn, today), gte(reservations.checkOut, today)),
      )),
      this.packages.list({ tenantId: params.tenantId }),
    ]);
    return rows.flatMap((row) => {
      const item = items.find((candidate) => candidate.id === row.packageId);
      if (!item) return [];
      const target = stayTargetOf(item);
      const problemUnder = (calendar: StayCalendar): string | undefined => {
        const period = resolveStayPeriod({ target, calendar, checkIn: row.checkIn, checkOut: row.checkOut });
        if (period.violation) return period.violation;
        return target.kind === 'lodging' && period.checkOut !== row.checkOut ? `A saída passaria a ser ${period.checkOut ?? '—'}` : undefined;
      };
      const reason = problemUnder(proposed);
      if (reason === undefined || problemUnder(current) !== undefined) return [];
      return [{ reservationId: row.id, code: row.code, packageName: row.packageName ?? item.name, checkIn: row.checkIn, checkOut: row.checkOut, reason }];
    });
  }

  async history(tenantId: string): Promise<StayHistoryEntry[]> {
    const rows = await this.database.select({ event: auditEvents, actorName: users.name }).from(auditEvents).leftJoin(users, eq(users.id, auditEvents.actorId))
      .where(and(eq(auditEvents.tenantId, tenantId), eq(auditEvents.action, AUDIT_ACTION.STAY_RULE_CHANGED))).orderBy(desc(auditEvents.createdAt)).limit(HISTORY_LIMIT);
    return rows.map(({ event, actorName }) => ({ id: event.id, actorName, createdAt: event.createdAt.toISOString(), metadata: event.metadata }));
  }

  // Confirmed reservations touching the year (code and package only: the grid needs no guest data).
  async reservationsOfYear(params: { readonly tenantId: string; readonly year: number }): Promise<CalendarReservation[]> {
    const from = `${params.year}-01-01`;
    const to = `${params.year}-12-31`;
    const rows = await this.database.select({
      id: reservations.id, code: reservations.code, kind: reservations.kind, packageId: reservations.packageId, packageName: reservations.packageName, checkIn: reservations.checkIn, checkOut: reservations.checkOut,
    }).from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), inArray(reservations.status, [...DATE_HOLDING_STATUSES]), lte(reservations.checkIn, to), or(gte(reservations.checkIn, from), gte(reservations.checkOut, from)),
    )).orderBy(reservations.checkIn);
    return rows;
  }

  private toItem(params: { readonly kind: StayRuleKind; readonly row: Record<string, unknown> }): unknown {
    if (params.kind === STAY_RULE_KIND.SEASON) return toSeason(params.row as typeof bookingSeasons.$inferSelect);
    if (params.kind === STAY_RULE_KIND.DAY_OFF) return toDayOff(params.row as typeof staffDaysOff.$inferSelect);
    return toBlockedDate(params.row as typeof blockedDates.$inferSelect);
  }

  // Before and after of the rule (no personal data in these rows), so the history shows what changed.
  private async audit(params: ActorContext & { readonly kind: StayRuleKind; readonly targetId: string | undefined; readonly change: string; readonly before: unknown; readonly after: unknown }): Promise<void> {
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, actorKind: params.actorId ? AUDIT_ACTOR.STAFF : AUDIT_ACTOR.SYSTEM, ip: params.ip,
      action: AUDIT_ACTION.STAY_RULE_CHANGED, targetKind: params.kind, targetId: params.targetId,
      metadata: { change: params.change, kind: params.kind, before: params.before ?? null, after: params.after ?? null },
    });
  }
}
