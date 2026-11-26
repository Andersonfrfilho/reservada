// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { documents, sessions } from '@adatechnology/meta-whatsapp-module';
import { and, asc, desc, eq, gte, ilike, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import { toPhoneSearchDigits } from '@/modules/customers/customerSearch.routes';
import { canonicalPhoneSql } from '@/shared/text/formatters';

export const FILE_CATEGORY = { IMAGE: 'image', DOCUMENT: 'document', AUDIO: 'audio', VIDEO: 'video' } as const;
const MIME_PREFIX_BY_CATEGORY: Readonly<Record<string, string>> = { image: 'image/%', document: 'application/%', audio: 'audio/%', video: 'video/%' };
const DAY_MILLISECONDS = 86_400_000;
const MAXIMUM_PAGE_SIZE = 100;

export type DocumentListParams = {
  readonly tenantId: string;
  readonly search?: string | undefined;
  readonly sources?: readonly string[] | undefined;
  readonly categories?: readonly string[] | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly conversationId?: string | undefined;
  // Canonical phones of one customer: only the files of their conversations.
  readonly phones?: readonly string[] | undefined;
  readonly sortDirection?: 'asc' | 'desc' | undefined;
  readonly page?: number | undefined;
  readonly limit?: number | undefined;
};

export type DocumentView = {
  readonly id: string; readonly conversationId: string; readonly filename: string; readonly mimeType: string; readonly sizeBytes: number;
  readonly source: string; readonly linkedAt: string; readonly contactName: string | null;
};

const contactName = sql<string | null>`(select ${contacts.name} from ${contacts} where ${contacts.tenantId} = ${documents.companyId}
  and ${canonicalPhoneSql(contacts.phone)} = ${canonicalPhoneSql(sessions.whatsappNumber)} limit 1)`;

function searchCondition(term: string): SQL | undefined {
  const text = term.replace(/[%_\\]/g, (character) => `\\${character}`);
  const conditions: SQL[] = [ilike(documents.filename, `%${text}%`), sql`${contactName} ilike ${`%${text}%`}`];
  const digits = toPhoneSearchDigits(term);
  if (digits) conditions.push(like(sessions.whatsappNumber, `%${digits}%`));
  return or(...conditions);
}

function categoryCondition(categories: readonly string[]): SQL | undefined {
  const patterns = categories.map((category) => MIME_PREFIX_BY_CATEGORY[category]).filter((pattern): pattern is string => Boolean(pattern));
  return patterns.length > 0 ? or(...patterns.map((pattern) => like(documents.mimeType, pattern))) : undefined;
}

// Period is by calendar day of the link instant; `to` is inclusive.
function periodConditions(params: Pick<DocumentListParams, 'from' | 'to'>): (SQL | undefined)[] {
  const from = params.from ? new Date(`${params.from}T00:00:00-03:00`) : undefined;
  const to = params.to ? new Date(new Date(`${params.to}T00:00:00-03:00`).getTime() + DAY_MILLISECONDS) : undefined;
  return [from && !Number.isNaN(from.getTime()) ? gte(documents.linkedAt, from) : undefined, to && !Number.isNaN(to.getTime()) ? lt(documents.linkedAt, to) : undefined];
}

// Files of every conversation of the company, with the contact they came from (the module's own use case lacks type and period filters).
export async function listCompanyDocuments(params: DocumentListParams & { readonly database: Database }): Promise<{ documents: DocumentView[]; total: number }> {
  const limit = Math.min(params.limit ?? 20, MAXIMUM_PAGE_SIZE);
  const page = Math.max(params.page ?? 1, 1);
  const scope = and(
    eq(documents.companyId, params.tenantId),
    params.search ? searchCondition(params.search) : undefined,
    params.sources?.length ? inArray(documents.source, [...params.sources]) : undefined,
    params.categories?.length ? categoryCondition(params.categories) : undefined,
    params.conversationId ? eq(documents.sessionId, params.conversationId) : undefined,
    params.phones ? inArray(canonicalPhoneSql(sessions.whatsappNumber), [...params.phones]) : undefined,
    ...periodConditions(params),
  );
  const order = params.sortDirection === 'asc' ? asc(documents.linkedAt) : desc(documents.linkedAt);
  const [rows, [counted]] = await Promise.all([
    params.database.select({
      id: documents.uploadId, conversationId: documents.sessionId, filename: documents.filename, mimeType: documents.mimeType, sizeBytes: documents.sizeBytes,
      source: documents.source, linkedAt: documents.linkedAt, contactName,
    }).from(documents).innerJoin(sessions, eq(sessions.id, documents.sessionId)).where(scope).orderBy(order).limit(limit).offset((page - 1) * limit),
    params.database.select({ total: sql<number>`count(*)::int` }).from(documents).innerJoin(sessions, eq(sessions.id, documents.sessionId)).where(scope),
  ]);
  return { documents: rows.map((row) => ({ ...row, linkedAt: row.linkedAt.toISOString() })), total: counted?.total ?? 0 };
}
