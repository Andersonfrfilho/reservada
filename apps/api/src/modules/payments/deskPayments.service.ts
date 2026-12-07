// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { CHARGE_STATUS, MANUAL_CHARGE_METHOD_VALUES, type ChargeWithRefundsDto } from '@adatechnology/payment-contracts';
import { ChargeInvalidStateError, ChargeNotFoundError, toChargeWithRefundsDto, type ChargeModule } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { detectImageMime } from '@/modules/catalog/productImages';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { BRAZILIAN_CURRENCY, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

export const RECEIPT_PATH = '/v1/payments/receipts';
export const MAXIMUM_RECEIPT_BYTES = 8 * 1024 * 1024;
const RECEIPT_URL_LIFETIME_MS = 5 * 60_000;
const RECEIPT_SIGNING_CONTEXT = 'payment-receipt-url';
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46];
const OPEN_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.PENDING, CHARGE_STATUS.AUTHORIZED]);

type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
type Dependencies = {
  readonly database: Database;
  readonly storage: ObjectStorage;
  readonly signingSecret: string;
  readonly charges: Pick<ChargeModule['useCases'], 'recordManualCharge' | 'getCharge' | 'listRefunds' | 'listByReference' | 'cancelCharge'>;
  readonly now?: (() => Date) | undefined;
};
export type RecordDeskParams = { readonly actor: StaffActor; readonly reference: string; readonly purpose: string; readonly amountCents: number; readonly method: string; readonly receiptObjectKey?: string | undefined };

const receiptPrefixOf = (tenantId: string): string => `tenants/${tenantId}/receipts/`;

export function detectReceiptMime(bytes: Uint8Array): string | undefined {
  if (PDF_MAGIC.every((byte, index) => bytes[index] === byte)) return 'application/pdf';
  const image = detectImageMime(bytes);
  return image === 'image/jpeg' || image === 'image/png' ? image : undefined;
}

// Money taken at the front desk (debit, cash, transfer): recorded as an approved charge by a person, the receipt in the company's private bucket, opened only by a short signed link.
// Recording it settles the reservation like any approved payment (the module's hook) and takes the open provider charge of the same purpose off, so the guest is never charged twice.
export class DeskPaymentsService {
  constructor(private readonly dependencies: Dependencies) {}

  async uploadReceipt(params: { readonly tenantId: string; readonly bytes: Uint8Array }): Promise<{ readonly objectKey: string }> {
    if (params.bytes.byteLength > MAXIMUM_RECEIPT_BYTES) throw new ValidationError('O comprovante passa de 8 MB');
    const contentType = detectReceiptMime(params.bytes);
    if (!contentType) throw new ValidationError('Envie o comprovante em PDF, JPG ou PNG');
    const objectKey = `${receiptPrefixOf(params.tenantId)}${randomUUID()}`;
    await this.dependencies.storage.put({ key: objectKey, bytes: params.bytes, contentType });
    return { objectKey };
  }

  async record(params: RecordDeskParams): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    if (!MANUAL_CHARGE_METHOD_VALUES.includes(params.method as never)) throw new ValidationError('No balcão só débito, dinheiro ou transferência; Pix, cartão e boleto passam pela Stripe');
    if (params.receiptObjectKey !== undefined && !params.receiptObjectKey.startsWith(receiptPrefixOf(actor.tenantId))) throw new NotFoundError('Comprovante');
    const reservationId = await this.reservationIdOf({ tenantId: actor.tenantId, reference: params.reference });
    const { charge } = await this.dependencies.charges.recordManualCharge({
      tenantKey: actor.tenantId, reference: params.reference, purpose: params.purpose, amount: { cents: params.amountCents, currency: BRAZILIAN_CURRENCY },
      method: params.method, recordedBy: actor.actorId, idempotencyKey: `desk:${randomUUID()}`, receiptObjectKey: params.receiptObjectKey,
    });
    await this.cancelOpenOfPurpose({ tenantId: actor.tenantId, reference: params.reference, purpose: params.purpose, keepId: charge.id });
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_DESK_PAYMENT, targetKind: 'reservation', targetId: reservationId,
      metadata: { origin: 'panel', chargeId: charge.id, method: params.method, amountCents: params.amountCents, hasReceipt: params.receiptObjectKey !== undefined },
    });
    return toChargeWithRefundsDto(charge, []);
  }

  async receiptUrl(params: { readonly tenantId: string; readonly chargeId: string }): Promise<string> {
    const charge = await this.dependencies.charges.getCharge({ id: params.chargeId, tenantKey: params.tenantId }).catch((error: unknown) => {
      throw error instanceof ChargeNotFoundError ? new NotFoundError('Cobrança') : error;
    });
    const key = charge.receiptObjectKey;
    if (!key || !key.startsWith(receiptPrefixOf(params.tenantId))) throw new NotFoundError('Comprovante');
    const expiresAt = (this.dependencies.now?.() ?? new Date()).getTime() + RECEIPT_URL_LIFETIME_MS;
    const token = createMediaToken({ secret: this.dependencies.signingSecret, context: RECEIPT_SIGNING_CONTEXT, claims: { key, disposition: 'inline', expiresAt } });
    return `${RECEIPT_PATH}/${token}`;
  }

  // The signed link itself: nothing but a valid, unexpired token opens the file.
  async openReceipt(token: string): Promise<{ readonly bytes: Buffer; readonly contentType: string } | undefined> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: RECEIPT_SIGNING_CONTEXT, token, now: (this.dependencies.now?.() ?? new Date()).getTime() });
    if (!claims) return undefined;
    const bytes = await this.dependencies.storage.get(claims.key);
    if (!bytes) return undefined;
    return { bytes, contentType: detectReceiptMime(bytes) ?? 'application/octet-stream' };
  }

  private async reservationIdOf(params: { readonly tenantId: string; readonly reference: string }): Promise<string> {
    const reservationId = params.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? params.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : '';
    const [row] = reservationId ? await this.dependencies.database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, reservationId))) : [];
    if (!row) throw new NotFoundError('Reserva');
    return row.id;
  }

  private async cancelOpenOfPurpose(params: { readonly tenantId: string; readonly reference: string; readonly purpose: string; readonly keepId: string }): Promise<void> {
    const open = (await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: params.reference }))
      .filter((charge) => charge.id !== params.keepId && charge.purpose === params.purpose && OPEN_STATUSES.has(charge.status));
    for (const charge of open) {
      await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: params.tenantId }).catch((error: unknown) => {
        if (!(error instanceof ChargeInvalidStateError)) throw error;
      });
    }
  }
}
