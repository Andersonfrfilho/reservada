// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ExpenseModule } from '@adatechnology/expense-module';
import { and, asc, count, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { expenseAttachments } from '@/infra/database/schema';
import { buildObjectKey, sha256Hex } from '@/infra/storage/objectKey';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import {
  EXPENSE_ATTACHMENT_FILE_PATH, EXPENSE_ATTACHMENT_LINK_LIFETIME_MS, EXPENSE_ATTACHMENT_MAXIMUM_BYTES, EXPENSE_ATTACHMENT_MIME_TYPES,
  EXPENSE_ATTACHMENT_SIGNING_CONTEXT, EXPENSE_ATTACHMENTS_PER_EXPENSE,
} from './expenses.constant';

const FILE_NAME_MAXIMUM_LENGTH = 160;
const UNSAFE_FILE_NAME = /[^\p{L}\p{N} ._()-]+/gu;

export type ExpenseAttachmentView = {
  readonly id: string;
  readonly expenseId: string;
  readonly occurrenceId: string | null;
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: number;
  readonly createdAt: string;
};

type AttachmentRow = typeof expenseAttachments.$inferSelect;

function toView(row: AttachmentRow): ExpenseAttachmentView {
  return { id: row.id, expenseId: row.expenseId, occurrenceId: row.occurrenceId, fileName: row.fileName, mimeType: row.mimeType, bytes: row.bytes, createdAt: row.createdAt.toISOString() };
}

// Only letters, digits and a few signs: the name goes back in a Content-Disposition header.
export function safeFileName(name: string): string {
  const cleaned = name.normalize('NFC').replace(UNSAFE_FILE_NAME, '-').replace(/-+/g, '-').trim().slice(-FILE_NAME_MAXIMUM_LENGTH);
  return cleaned === '' || cleaned === '.' ? 'anexo' : cleaned;
}

// The bill, receipt or invoice of an account to pay. The file goes to the private bucket of the environment; the database keeps only the key.
export class ExpenseAttachmentsService {
  constructor(private readonly dependencies: { readonly database: Database; readonly storage: ObjectStorage; readonly expenses: ExpenseModule; readonly signingSecret: string }) {}

  async list(params: { readonly tenantId: string; readonly expenseId: string }): Promise<ExpenseAttachmentView[]> {
    await this.assertExpense(params);
    const rows = await this.dependencies.database.select().from(expenseAttachments)
      .where(and(eq(expenseAttachments.tenantId, params.tenantId), eq(expenseAttachments.expenseId, params.expenseId))).orderBy(asc(expenseAttachments.createdAt));
    return rows.map(toView);
  }

  async add(params: { readonly tenantId: string; readonly expenseId: string; readonly occurrenceId?: string | undefined; readonly actorId: string; readonly file: File }): Promise<ExpenseAttachmentView> {
    await this.assertExpense(params);
    if (params.occurrenceId) await this.assertOccurrence({ tenantId: params.tenantId, expenseId: params.expenseId, occurrenceId: params.occurrenceId });
    const mimeType = params.file.type.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!EXPENSE_ATTACHMENT_MIME_TYPES.has(mimeType)) throw new ValidationError('Envie PDF, foto (JPG, PNG, WebP) ou XML da nota');
    if (params.file.size === 0) throw new ValidationError('O arquivo está vazio');
    if (params.file.size > EXPENSE_ATTACHMENT_MAXIMUM_BYTES) throw new ValidationError('O arquivo pode ter no máximo 10 MB');
    const [existing] = await this.dependencies.database.select({ value: count() }).from(expenseAttachments)
      .where(and(eq(expenseAttachments.tenantId, params.tenantId), eq(expenseAttachments.expenseId, params.expenseId)));
    if ((existing?.value ?? 0) >= EXPENSE_ATTACHMENTS_PER_EXPENSE) throw new ValidationError(`No máximo ${EXPENSE_ATTACHMENTS_PER_EXPENSE} anexos por conta`);
    const bytes = new Uint8Array(await params.file.arrayBuffer());
    const objectKey = buildObjectKey({ tenantId: params.tenantId, area: 'expenses' });
    await this.dependencies.storage.put({ key: objectKey, bytes, contentType: mimeType });
    const [row] = await this.dependencies.database.insert(expenseAttachments).values({
      tenantId: params.tenantId, expenseId: params.expenseId, occurrenceId: params.occurrenceId ?? null, objectKey, fileName: safeFileName(params.file.name),
      mimeType, bytes: bytes.byteLength, sha256: sha256Hex(bytes), createdBy: params.actorId,
    }).returning();
    if (!row) throw new Error('expense attachment insert returned nothing');
    return toView(row);
  }

  async remove(params: { readonly tenantId: string; readonly attachmentId: string }): Promise<ExpenseAttachmentView> {
    const row = await this.rowOf(params);
    await this.dependencies.database.delete(expenseAttachments).where(and(eq(expenseAttachments.tenantId, params.tenantId), eq(expenseAttachments.id, row.id)));
    await this.dependencies.storage.delete(row.objectKey);
    return toView(row);
  }

  // A 5-minute signed link: the panel opens it in a new tab; nothing about the bucket is exposed.
  async linkOf(params: { readonly tenantId: string; readonly attachmentId: string; readonly now: number }): Promise<{ readonly url: string; readonly attachment: ExpenseAttachmentView }> {
    const row = await this.rowOf(params);
    const claims = { key: `${params.tenantId}:${row.id}`, disposition: 'inline' as const, expiresAt: params.now + EXPENSE_ATTACHMENT_LINK_LIFETIME_MS };
    const token = createMediaToken({ secret: this.dependencies.signingSecret, context: EXPENSE_ATTACHMENT_SIGNING_CONTEXT, claims });
    return { url: `${EXPENSE_ATTACHMENT_FILE_PATH}/${token}`, attachment: toView(row) };
  }

  async fileOf(params: { readonly token: string; readonly now: number }): Promise<{ readonly row: AttachmentRow; readonly bytes: Buffer } | undefined> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: EXPENSE_ATTACHMENT_SIGNING_CONTEXT, token: params.token, now: params.now });
    const [tenantId, attachmentId] = claims?.key.split(':') ?? [];
    if (!tenantId || !attachmentId) return undefined;
    const row = await this.rowOf({ tenantId, attachmentId }).catch(() => undefined);
    const bytes = row ? await this.dependencies.storage.get(row.objectKey) : undefined;
    return row && bytes ? { row, bytes } : undefined;
  }

  private async rowOf(params: { readonly tenantId: string; readonly attachmentId: string }): Promise<AttachmentRow> {
    const [row] = await this.dependencies.database.select().from(expenseAttachments)
      .where(and(eq(expenseAttachments.tenantId, params.tenantId), eq(expenseAttachments.id, params.attachmentId)));
    if (!row) throw new NotFoundError('Anexo');
    return row;
  }

  // The module answers "not found" for an account of another company, so the check is also the tenant guard.
  private async assertExpense(params: { readonly tenantId: string; readonly expenseId: string }): Promise<void> {
    await this.dependencies.expenses.expenses.getExpense({ companyId: params.tenantId, id: params.expenseId }).catch(() => { throw new NotFoundError('Lançamento'); });
  }

  private async assertOccurrence(params: { readonly tenantId: string; readonly expenseId: string; readonly occurrenceId: string }): Promise<void> {
    const occurrence = await this.dependencies.expenses.expenses.getOccurrence({ companyId: params.tenantId, id: params.occurrenceId }).catch(() => undefined);
    if (!occurrence || occurrence.expenseId !== params.expenseId) throw new NotFoundError('Vencimento');
  }
}
