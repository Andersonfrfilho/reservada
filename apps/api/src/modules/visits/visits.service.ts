// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { visitRequests } from '@/infra/database/schema';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { formatPhone } from '@/shared/text/formatters';
import { insertWithUniqueCode } from '@/shared/text/publicCode';

import type { VisitRequestBody } from './visitRequest.schema';
import { VISIT_CODE_PREFIX, type VisitOccasion, type VisitStatus } from './visits.constant';

export type VisitView = {
  readonly id: string; readonly code: string; readonly guestName: string; readonly guestPhone: string; readonly guestPhoneFormatted: string; readonly eventDate: string; readonly guests: number;
  readonly occasionKind: VisitOccasion; readonly occasionNote: string | null; readonly visitDate: string | null; readonly visitTime: string | null;
  readonly message: string; readonly status: VisitStatus; readonly statusNote: string; readonly createdAt: string;
};

function toView(row: typeof visitRequests.$inferSelect): VisitView {
  return {
    id: row.id, code: row.code, guestName: row.guestName, guestPhone: row.guestPhone, guestPhoneFormatted: formatPhone(row.guestPhone), eventDate: row.eventDate, guests: row.guests,
    occasionKind: row.occasionKind as VisitOccasion, occasionNote: row.occasionNote, visitDate: row.visitDate, visitTime: row.visitTime, message: row.message,
    status: row.status as VisitStatus, statusNote: row.statusNote, createdAt: row.createdAt.toISOString(),
  };
}

// Requests to visit the event space: created on the site, answered by the team in the panel.
export class VisitsService {
  // Plugged by the application: the bell and the e-mail of the team.
  onCreated?: (tenantId: string, view: VisitView) => Promise<void>;
  // A visit was created or answered: the staff calendars follow it (spec 010). Best effort, never breaks the request.
  onChanged?: (tenantId: string, visitId: string) => void;

  constructor(private readonly database: Database, private readonly contactsRepository: ContactsRepository) {}

  async create(params: { readonly tenantId: string; readonly today: string; readonly input: VisitRequestBody; readonly ip: string | undefined; readonly locale?: SiteLocale | undefined }): Promise<VisitView> {
    const { input } = params;
    if (input.eventDate < params.today) throw new ValidationError('Escolha uma data de hoje em diante');
    if (input.visitDate !== undefined && input.visitDate < params.today) throw new ValidationError('A visita precisa ser de hoje em diante');
    const row = await this.database.transaction(async (transaction) => {
      const contact = await this.contactsRepository.upsert({ executor: transaction, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
      const created = await insertWithUniqueCode({
        prefix: VISIT_CODE_PREFIX,
        insert: (code) => transaction.transaction(async (savepoint) => {
          const [inserted] = await savepoint.insert(visitRequests).values({
            tenantId: params.tenantId, code, locale: params.locale ?? DEFAULT_SITE_LOCALE, guestName: input.guestName, guestPhone: contact.phone, eventDate: input.eventDate, guests: input.guests, occasionKind: input.occasionKind,
            occasionNote: input.occasionNote ?? null, visitDate: input.visitDate ?? null, visitTime: input.visitTime ?? null, message: input.message, privacyAcceptedAt: new Date(),
          }).returning();
          if (!inserted) throw new Error('visit not saved');
          return inserted;
        }),
      });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.GUEST, action: AUDIT_ACTION.VISIT_REQUEST_CREATED,
        targetKind: 'visit_request', targetId: created.id, ip: params.ip, metadata: { code: created.code },
      });
      return created;
    });
    const view = toView(row);
    await this.onCreated?.(params.tenantId, view);
    this.onChanged?.(params.tenantId, view.id);
    return view;
  }

  async list(params: { readonly tenantId: string; readonly status?: VisitStatus | undefined }): Promise<VisitView[]> {
    const rows = await this.database.select().from(visitRequests)
      .where(and(eq(visitRequests.tenantId, params.tenantId), params.status ? eq(visitRequests.status, params.status) : undefined))
      .orderBy(sql`${visitRequests.status} = 'pending' desc`, desc(visitRequests.createdAt)).limit(500);
    return rows.map(toView);
  }

  async setStatus(params: { readonly tenantId: string; readonly id: string; readonly actorId: string | undefined; readonly ip: string | undefined; readonly status: VisitStatus; readonly statusNote: string }): Promise<VisitView> {
    const view = await this.changeStatus(params);
    this.onChanged?.(params.tenantId, view.id);
    return view;
  }

  private async changeStatus(params: { readonly tenantId: string; readonly id: string; readonly actorId: string | undefined; readonly ip: string | undefined; readonly status: VisitStatus; readonly statusNote: string }): Promise<VisitView> {
    return this.database.transaction(async (transaction) => {
      const [before] = await transaction.select().from(visitRequests).where(and(eq(visitRequests.id, params.id), eq(visitRequests.tenantId, params.tenantId))).for('update');
      if (!before) throw new NotFoundError('Visita');
      const [row] = await transaction.update(visitRequests).set({ status: params.status, statusNote: params.statusNote, updatedAt: new Date() }).where(eq(visitRequests.id, params.id)).returning();
      if (!row) throw new NotFoundError('Visita');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, action: AUDIT_ACTION.VISIT_REQUEST_STATUS_CHANGED, targetKind: 'visit_request', targetId: row.id,
        ip: params.ip, metadata: { code: row.code, from: before.status, to: params.status },
      });
      return toView(row);
    });
  }
}
