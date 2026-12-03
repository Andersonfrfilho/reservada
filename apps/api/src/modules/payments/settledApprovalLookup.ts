// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { paymentWebhookEvents, type StoredCharge } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

import { ASAAS_NOTICE } from './paymentVerification.constant';

// The charge module folds PAYMENT_CONFIRMED and PAYMENT_RECEIVED into one approval; the stored notice still says which one it was. No stored notice (a local operation) means the money is in hand.
export function createSettledApprovalLookup(database: Database): (params: { readonly charge: StoredCharge; readonly eventId: string }) => Promise<boolean> {
  return async ({ charge, eventId }) => {
    const [notice] = await database.select({ providerEventType: paymentWebhookEvents.providerEventType }).from(paymentWebhookEvents)
      .where(and(eq(paymentWebhookEvents.provider, charge.provider), eq(paymentWebhookEvents.eventId, eventId)));
    return notice?.providerEventType !== ASAAS_NOTICE.PAYMENT_CONFIRMED;
  };
}
