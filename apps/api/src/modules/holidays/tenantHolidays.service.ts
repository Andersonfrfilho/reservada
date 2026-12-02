// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { tenantHolidays } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError, TenantHolidayDuplicateError } from '@/shared/errors/AppError';

import type { HolidayCalendarProvider } from './holidayCalendar.provider';

const UNIQUE_VIOLATION = '23505';

export type TenantHoliday = { readonly id: string; readonly date: string; readonly name: string; readonly isRecurring: boolean };
type ActorContext = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

function toHoliday(row: typeof tenantHolidays.$inferSelect): TenantHoliday {
  return { id: row.id, date: row.date, name: row.name, isRecurring: row.isRecurring };
}

function errorCodeOf(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code;
}

// Municipal and company holidays; every write is scoped by the tenant of the token and leaves an audit entry.
export class TenantHolidaysService {
  constructor(private readonly database: Database, private readonly calendars: Pick<HolidayCalendarProvider, 'invalidate'>) {}

  async list(tenantId: string): Promise<TenantHoliday[]> {
    const rows = await this.database.select().from(tenantHolidays).where(eq(tenantHolidays.tenantId, tenantId)).orderBy(asc(tenantHolidays.date));
    return rows.map(toHoliday);
  }

  async create(params: ActorContext & { readonly date: string; readonly name: string; readonly isRecurring: boolean }): Promise<TenantHoliday> {
    try {
      const created = await this.database.transaction(async (transaction) => {
        const [row] = await transaction.insert(tenantHolidays).values({ tenantId: params.tenantId, date: params.date, name: params.name, isRecurring: params.isRecurring }).returning();
        if (!row) throw new NotFoundError('Feriado');
        await recordAudit({
          executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_HOLIDAY_CREATED,
          targetKind: 'tenant_holiday', targetId: row.id, metadata: { after: toHoliday(row) },
        });
        return row;
      });
      this.calendars.invalidate(params.tenantId);
      return toHoliday(created);
    } catch (error) {
      if (errorCodeOf(error) === UNIQUE_VIOLATION) throw new TenantHolidayDuplicateError();
      throw error;
    }
  }

  async remove(params: ActorContext & { readonly holidayId: string }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [row] = await transaction.delete(tenantHolidays)
        .where(and(eq(tenantHolidays.id, params.holidayId), eq(tenantHolidays.tenantId, params.tenantId))).returning();
      if (!row) throw new NotFoundError('Feriado');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_HOLIDAY_REMOVED,
        targetKind: 'tenant_holiday', targetId: row.id, metadata: { before: toHoliday(row) },
      });
    });
    this.calendars.invalidate(params.tenantId);
  }
}
