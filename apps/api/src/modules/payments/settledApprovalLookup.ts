// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PAYMENT_METHOD } from '@adatechnology/payment-contracts';
import { paymentWebhookEvents, WEBHOOK_EVENT_STATUS, type StoredCharge } from '@adatechnology/payment-module';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

import { ASAAS_NOTICE } from './paymentVerification.constant';

const LOCAL_EVENT_ID_PREFIX = 'local:';
// The notice reached the module only after the company's Asaas account confirmed it (a refused check leaves it failed), so these two statuses mean "verified".
const VERIFIED_NOTICE_STATUSES = [WEBHOOK_EVENT_STATUS.APPLIED, WEBHOOK_EVENT_STATUS.IGNORED];

// The charge module folds PAYMENT_CONFIRMED and PAYMENT_RECEIVED into one approval; the stored notice still says which one it was. Only a local operation (front desk, manual) has no stored notice and means money in hand:
// any other id without a stored notice is unknown and does not settle. Owner decision 2026-12-05: a credit card's PAYMENT_CONFIRMED settles (the issuer approved it; the money only clears
// about 30 days later, too long to leave the guest without a confirmed stay). A PAYMENT_CONFIRMED hook also settles when a verified PAYMENT_RECEIVED of the same charge already came (the module ignored it, so it fired no hook).
export function createSettledApprovalLookup(database: Database): (params: { readonly charge: StoredCharge; readonly eventId: string }) => Promise<boolean> {
  return async ({ charge, eventId }) => {
    if (eventId.startsWith(LOCAL_EVENT_ID_PREFIX)) return true;
    const [notice] = await database.select({ providerEventType: paymentWebhookEvents.providerEventType, paymentMethod: paymentWebhookEvents.paymentMethod }).from(paymentWebhookEvents)
      .where(and(eq(paymentWebhookEvents.tenantKey, charge.tenantKey), eq(paymentWebhookEvents.provider, charge.provider), eq(paymentWebhookEvents.eventId, eventId)));
    if (!notice) return false;
    if (notice.providerEventType !== ASAAS_NOTICE.PAYMENT_CONFIRMED) return true;
    if (notice.paymentMethod === PAYMENT_METHOD.CREDIT_CARD) return true;
    const [cleared] = await database.select({ id: paymentWebhookEvents.id }).from(paymentWebhookEvents).where(and(
      eq(paymentWebhookEvents.tenantKey, charge.tenantKey), eq(paymentWebhookEvents.provider, charge.provider), eq(paymentWebhookEvents.chargeId, charge.id),
      eq(paymentWebhookEvents.providerEventType, ASAAS_NOTICE.PAYMENT_RECEIVED), inArray(paymentWebhookEvents.status, VERIFIED_NOTICE_STATUSES),
    )).limit(1);
    return cleared !== undefined;
  };
}
