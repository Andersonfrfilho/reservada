// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit, type AuditAction } from '@/modules/staff/shared/audit';
import { NotFoundError, StayRecordAlreadyExistsError, ValidationError } from '@/shared/errors/AppError';
import { readLocalClock } from '@/shared/time/dates';

import { STAY_RECORD_KIND, type StayRecord, type StayRecordKind } from './stayRecords.types';

const ACTION_OF_KIND: Readonly<Record<StayRecordKind, AuditAction>> = { check_in: AUDIT_ACTION.RESERVATION_CHECKED_IN, check_out: AUDIT_ACTION.RESERVATION_CHECKED_OUT };
const KIND_OF_ACTION: Readonly<Record<string, StayRecordKind>> = { [AUDIT_ACTION.RESERVATION_CHECKED_IN]: STAY_RECORD_KIND.CHECK_IN, [AUDIT_ACTION.RESERVATION_CHECKED_OUT]: STAY_RECORD_KIND.CHECK_OUT };
const RECORDABLE_KINDS: ReadonlySet<string> = new Set(['lodging', 'event']);
const MESSAGE = {
  NOT_CONFIRMED: 'Só uma reserva confirmada tem entrada e saída',
  TOO_EARLY: 'A entrada só pode ser registrada a partir do dia da chegada',
  DOCUMENT: 'Confira o documento oficial com foto do hóspede antes de registrar a entrada',
  NO_CHECK_IN: 'Registre a entrada antes da saída',
} as const;

type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

// Proof that the stay was used (what a card dispute asks after the term): the team records the arrival, with the photo ID checked, and the departure.
// Kept in the reservation history (who, when, from where), one of each per reservation; the dispute dossier reads them from there.
export class StayRecordsService {
  constructor(private readonly database: Database, private readonly now: () => Date = () => new Date()) {}

  async list(params: { readonly tenantId: string; readonly reservationId: string }): Promise<StayRecord[]> {
    await this.rowOf(params);
    const events = await this.database.select({ action: auditEvents.action, actorId: auditEvents.actorId, metadata: auditEvents.metadata, createdAt: auditEvents.createdAt }).from(auditEvents)
      .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, params.reservationId), inArray(auditEvents.action, Object.keys(KIND_OF_ACTION))))
      .orderBy(asc(auditEvents.createdAt));
    return events.map((event) => ({
      kind: KIND_OF_ACTION[event.action] ?? STAY_RECORD_KIND.CHECK_IN, recordedAt: event.createdAt.toISOString(), recordedBy: event.actorId,
      isDocumentChecked: event.metadata['isDocumentChecked'] === true, note: typeof event.metadata['note'] === 'string' ? event.metadata['note'] : '',
    }));
  }

  async record(params: { readonly actor: StaffActor; readonly reservationId: string; readonly kind: StayRecordKind; readonly isDocumentChecked: boolean; readonly note: string }): Promise<StayRecord[]> {
    const { actor } = params;
    const row = await this.rowOf({ tenantId: actor.tenantId, reservationId: params.reservationId });
    if (row.status !== 'confirmed' || !RECORDABLE_KINDS.has(row.kind)) throw new ValidationError(MESSAGE.NOT_CONFIRMED);
    const existing = await this.list({ tenantId: actor.tenantId, reservationId: row.id });
    this.assertRecordable({ kind: params.kind, isDocumentChecked: params.isDocumentChecked, checkIn: row.checkIn, timezone: row.timezone, existing });
    await recordAudit({
      executor: this.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: ACTION_OF_KIND[params.kind], targetKind: 'reservation', targetId: row.id,
      metadata: { origin: 'panel', isDocumentChecked: params.isDocumentChecked, note: params.note.trim() },
    });
    return this.list({ tenantId: actor.tenantId, reservationId: row.id });
  }

  private assertRecordable(params: { readonly kind: StayRecordKind; readonly isDocumentChecked: boolean; readonly checkIn: string; readonly timezone: string; readonly existing: readonly StayRecord[] }): void {
    if (params.existing.some((record) => record.kind === params.kind)) throw new StayRecordAlreadyExistsError(params.kind);
    if (params.kind === STAY_RECORD_KIND.CHECK_OUT) {
      if (!params.existing.some((record) => record.kind === STAY_RECORD_KIND.CHECK_IN)) throw new ValidationError(MESSAGE.NO_CHECK_IN);
      return;
    }
    if (!params.isDocumentChecked) throw new ValidationError(MESSAGE.DOCUMENT, { field: 'isDocumentChecked' });
    if (readLocalClock({ now: this.now(), timezone: params.timezone }).date < params.checkIn) throw new ValidationError(MESSAGE.TOO_EARLY);
  }

  private async rowOf(params: { readonly tenantId: string; readonly reservationId: string }) {
    const [row] = await this.database.select({ id: reservations.id, status: reservations.status, kind: reservations.kind, checkIn: reservations.checkIn, timezone: tenants.timezone })
      .from(reservations).innerJoin(tenants, eq(tenants.id, reservations.tenantId))
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}
