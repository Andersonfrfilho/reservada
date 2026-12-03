// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservationCompanions, reservations } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { isGender, resolveBirthDate, resolveWelcome, type WelcomeInput } from '@/shared/booking/welcome';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { listAddonsByReservation, replaceReservationAddons } from './reservationAddons.queries';
import { resolveAddonChange } from './reservationAddons.rules';
import { prepareCompanions, type PreparedCompanion } from './reservationCompanion.rules';
import { toCompanionView, type CompanionInput, type CompanionRow, type CompanionView } from './reservationCompanion.types';
import { CompanionsLimitExceededError, CompanionsLockedError } from './reservationCompanions.errors';
import { dedupeCompanionHistory, MAXIMUM_COMPANION_HISTORY, type CompanionHistoryEntry } from '@/shared/booking/companionHistory';
import { listCompanionHistoryRows, listCompanionRows, listCompanionViews } from './reservationCompanions.queries';
import { toWelcomeView, LIVE_RESERVATION_STATUSES, type ReservationRow, type ReservationStatus, type WelcomeView } from './reservation.types';
import type { ReservationsService } from './reservations.service';

type CompanionActor = { readonly kind: (typeof AUDIT_ACTOR)[keyof typeof AUDIT_ACTOR]; readonly id: string | undefined; readonly ip: string | undefined };
const GUEST_EDITABLE_STATUSES: readonly ReservationStatus[] = ['pending', ...LIVE_RESERVATION_STATUSES];

// What is stored, without ids and timestamps: two saves of the same list compare equal.
function fingerprint(companions: readonly (PreparedCompanion | CompanionRow)[]): string {
  return JSON.stringify(companions.map((companion) => [
    companion.position, companion.name, companion.ageGroup, companion.childAge, companion.dietaryNotes, companion.notes,
    companion.documentKind ?? null, companion.documentValue ?? null, companion.phone ?? null, companion.gender ?? null, companion.birthDate ?? null,
  ]));
}

export class ReservationCompanionsService {
  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService) {}

  async listForStaff(params: { readonly tenantId: string; readonly reservationId: string }): Promise<CompanionView[]> {
    const row = await this.reservationsService.findRow(params);
    return listCompanionViews({ executor: this.database, reservationId: row.id });
  }

  async replaceForStaff(params: { readonly tenantId: string; readonly reservationId: string; readonly companions: readonly CompanionInput[]; readonly actorId: string | undefined; readonly ip: string | undefined }): Promise<CompanionView[]> {
    const row = await this.reservationsService.findRow(params);
    return this.replace({ row, companions: params.companions, actor: { kind: AUDIT_ACTOR.STAFF, id: params.actorId, ip: params.ip } });
  }

  async listForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<CompanionView[]> {
    const row = await this.findGuestReservation(params);
    return listCompanionViews({ executor: this.database, reservationId: row.id });
  }

  // Only the guest's own reservations (the join is by account); deduplicated by name, newest details first.
  async listHistoryForGuest(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<CompanionHistoryEntry[]> {
    const rows = await listCompanionHistoryRows({ executor: this.database, ...params, fetchLimit: MAXIMUM_COMPANION_HISTORY * 10 });
    return dedupeCompanionHistory({ entries: rows });
  }

  // `today` is the tenant's local date: a guest edits up to the day of arrival.
  async replaceForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string; readonly today: string; readonly companions: readonly CompanionInput[]; readonly ip: string | undefined }): Promise<CompanionView[]> {
    const row = await this.findGuestReservation(params);
    if (!GUEST_EDITABLE_STATUSES.includes(row.status as ReservationStatus) || row.checkIn < params.today) throw new CompanionsLockedError();
    return this.replace({ row, companions: params.companions, actor: { kind: AUDIT_ACTOR.GUEST, id: params.guestAccountId, ip: params.ip } });
  }

  async getWelcomeForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<WelcomeView> {
    const row = await this.findGuestReservation(params);
    return toWelcomeView(row, await this.addonIdsOf(row.id));
  }

  // Same window as the companions: until the day of arrival, on a pending or confirmed reservation.
  async replaceWelcomeForGuest(params: {
    readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string; readonly today: string;
    readonly welcome: WelcomeInput & { readonly bookerGender?: string | null | undefined; readonly bookerBirthDate?: string | null | undefined; readonly addonIds?: readonly string[] | undefined; readonly offersConsent?: boolean | undefined }; readonly ip: string | undefined;
  }): Promise<WelcomeView> {
    const row = await this.findGuestReservation(params);
    if (!GUEST_EDITABLE_STATUSES.includes(row.status as ReservationStatus) || row.checkIn < params.today) throw new CompanionsLockedError();
    const welcome = resolveWelcome(params.welcome);
    const { addonIds } = params.welcome;
    const addonChange = addonIds === undefined ? undefined : await resolveAddonChange({
      database: this.database, tenantId: row.tenantId, addonIds, kind: row.kind, packageId: row.packageId, occasionKind: welcome.occasionKind,
      orderer: { birthDate: resolveBirthDate({ value: params.welcome.bookerBirthDate }) ?? row.bookerBirthDate, onDate: row.checkIn },
      storedIds: await this.addonIdsOf(row.id),
    });
    const bookerGender = params.welcome.bookerGender ?? null;
    if (bookerGender !== null && !isGender(bookerGender)) throw new ValidationError('Gênero inválido', { field: 'bookerGender' });
    const [updated] = await this.database.update(reservations).set({ ...welcome, bookerGender, bookerBirthDate: resolveBirthDate({ value: params.welcome.bookerBirthDate }), ...consentColumn(params.welcome.offersConsent, row), updatedAt: new Date() })
      .where(and(eq(reservations.tenantId, row.tenantId), eq(reservations.id, row.id))).returning();
    if (addonChange) await replaceReservationAddons({ executor: this.database, tenantId: row.tenantId, reservationId: row.id, change: addonChange });
    await recordAudit({
      executor: this.database, tenantId: row.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_WELCOME_CHANGED, targetKind: 'reservation', targetId: row.id, metadata: {},
    });
    this.reservationsService.publish({ tenantId: row.tenantId, reservationId: row.id });
    return toWelcomeView(updated ?? row, await this.addonIdsOf(row.id));
  }

  private async addonIdsOf(reservationId: string): Promise<string[]> {
    return ((await listAddonsByReservation({ executor: this.database, reservationIds: [reservationId] })).get(reservationId) ?? []).map((addon) => addon.productId);
  }

  // Object-level check: a code that exists but belongs to someone else answers exactly like one that does not exist.
  private async findGuestReservation(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(reservations.code, params.reservationCode),
    ));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  private async replace(params: { readonly row: ReservationRow; readonly companions: readonly CompanionInput[]; readonly actor: CompanionActor }): Promise<CompanionView[]> {
    const { row } = params;
    const maximum = row.guests - 1;
    if (params.companions.length > maximum) throw new CompanionsLimitExceededError({ maximum });
    const previous = await listCompanionRows({ executor: this.database, reservationId: row.id });
    const companions = prepareCompanions({
      companions: params.companions, isCompany: row.billingKind === 'company', existing: previous,
      party: { adults: row.adults, children: row.children, childrenAges: row.childrenAges },
    });
    if (fingerprint(previous) === fingerprint(companions)) return previous.map(toCompanionView);
    const saved = await this.database.transaction(async (transaction) => {
      await transaction.delete(reservationCompanions).where(eq(reservationCompanions.reservationId, row.id));
      const inserted = await insertCompanions({ executor: transaction, tenantId: row.tenantId, reservationId: row.id, companions });
      await recordAudit({
        executor: transaction, tenantId: row.tenantId, actorId: params.actor.id, actorKind: params.actor.kind, ip: params.actor.ip,
        action: AUDIT_ACTION.RESERVATION_COMPANIONS_CHANGED, targetKind: 'reservation', targetId: row.id,
        metadata: { previousCount: previous.length, count: companions.length },
      });
      return inserted;
    });
    this.reservationsService.publish({ tenantId: row.tenantId, reservationId: row.id });
    return saved;
  }
}

// Absent keeps the stored consent; true stamps it once; false revokes it.
function consentColumn(offersConsent: boolean | undefined, row: ReservationRow): { readonly offersConsentAt?: Date | null } {
  if (offersConsent === undefined) return {};
  if (offersConsent) return { offersConsentAt: row.offersConsentAt ?? new Date() };
  return { offersConsentAt: null };
}

export async function insertCompanions(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly reservationId: string; readonly companions: readonly PreparedCompanion[] }): Promise<CompanionView[]> {
  if (params.companions.length === 0) return [];
  const inserted = await params.executor.insert(reservationCompanions)
    .values(params.companions.map((companion) => ({ tenantId: params.tenantId, reservationId: params.reservationId, ...companion }))).returning();
  return inserted.sort((first, second) => first.position - second.position).map(toCompanionView);
}
