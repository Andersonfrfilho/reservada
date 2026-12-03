// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StoredCharge } from '@adatechnology/payment-module';
import type { charges } from '@adatechnology/payment-module/schema';

export type ChargeRow = typeof charges.$inferSelect;

// The same shape the charge module's store builds from a row. Kept here only because the module has no paginated listing yet
// (SDK follow-up: `listCharges` with filters and pages, or the mapper exported): when it ships, this file goes away.
export function toStoredChargeFromRow(row: ChargeRow): StoredCharge {
  const hasBoleto = row.boletoUrl !== null || row.boletoIdentificationField !== null || row.boletoBarCode !== null;
  return {
    id: row.id, tenantKey: row.tenantKey, reference: row.reference, purpose: row.purpose, kind: row.kind, manualMethod: row.manualMethod,
    amountCents: row.amountCents, currency: row.currency, refundedCents: row.refundedCents, status: row.status, statusReason: row.statusReason,
    provider: row.provider, providerChargeId: row.providerChargeId, providerPaymentId: row.providerPaymentId, paymentMethod: row.paymentMethod,
    dueAt: row.dueAt, idempotencyKey: row.idempotencyKey, payer: { name: row.payerName, email: row.payerEmail },
    pix: row.pixCopyPaste ? { copyPaste: row.pixCopyPaste, qrCodeBase64: row.pixQrCodeBase64, ticketUrl: row.pixTicketUrl } : null,
    paymentUrl: row.paymentUrl,
    boleto: hasBoleto ? { url: row.boletoUrl, identificationField: row.boletoIdentificationField, barCode: row.boletoBarCode } : null,
    recordedBy: row.recordedBy, receiptObjectKey: row.receiptObjectKey, createdAt: row.createdAt, updatedAt: row.updatedAt,
  } as StoredCharge;
}
