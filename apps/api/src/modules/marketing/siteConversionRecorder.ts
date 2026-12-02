// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { Tenant } from '@/modules/tenants/tenants.service';
import type { MarketingEvent } from '@/modules/tenants/shared/marketingEvents.constant';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { AttributionsService } from './attributions.service';
import type { EnqueueConversionParams, MarketingConversionQueue } from './conversionQueue';
import { CONVERSION_ENTITY } from './marketing.constant';
import type { MarketingFieldsInput } from './marketingFields.schema';

const logger = createLogger('marketing.site');
const ENQUEUE_MAXIMUM_TRIES = 3;
const ENQUEUE_BACKOFF_MILLISECONDS = 100;

export type RecordSiteConversionParams = {
  readonly tenant: Tenant;
  readonly marketing: MarketingFieldsInput;
  readonly eventName: MarketingEvent;
  readonly reservationId?: string | undefined;
  readonly orderId?: string | undefined;
};

// What a site request leaves behind for marketing: its origin on the reservation/order and, with the visitor's consent, a durable Meta conversion.
// Best effort by design: a failure here is logged (ids only) and never undoes or delays the booking.
export class SiteConversionRecorder {
  constructor(private readonly attributions: AttributionsService, private readonly queue: MarketingConversionQueue) {}

  async record(params: RecordSiteConversionParams): Promise<void> {
    try {
      await this.attach(params);
      await this.enqueue(params);
    } catch (error: unknown) {
      logger.warn('site conversion not recorded', { tenantId: params.tenant.id, error: describeError(error) });
    }
  }

  private async attach(params: RecordSiteConversionParams): Promise<void> {
    const { tenant, marketing } = params;
    if (marketing.attributionCode === undefined) return;
    const attributionId = await this.attributions.findIdByCode({ tenantId: tenant.id, code: marketing.attributionCode });
    if (attributionId === undefined) return;
    if (params.reservationId) await this.attributions.attachToReservation({ tenantId: tenant.id, reservationId: params.reservationId, attributionId });
    if (params.orderId) await this.attributions.attachToOrder({ tenantId: tenant.id, orderId: params.orderId, attributionId });
  }

  // The order of a table booking hangs from its reservation, which holds the contact data; a stay order has no reservation of its own to send.
  private async enqueue(params: RecordSiteConversionParams): Promise<void> {
    const { tenant, marketing } = params;
    if (marketing.adsConsent !== true) return;
    const isReservation = params.reservationId !== undefined;
    const entityId = params.reservationId ?? params.orderId;
    if (entityId === undefined) return;
    await this.enqueueWithRetry({
      tenant, eventId: marketing.marketingEventId ?? randomUUID(), eventName: params.eventName,
      entityKind: isReservation ? CONVERSION_ENTITY.RESERVATION : CONVERSION_ENTITY.ADVANCE_ORDER, entityId,
      metaBrowserId: marketing.metaBrowserId, metaClickId: marketing.metaClickId,
    });
  }
  // The booking is already committed, so a database hiccup here would silently lose the conversion: try a few times before giving up.
  private async enqueueWithRetry(params: EnqueueConversionParams): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.queue.enqueue(params);
        return;
      } catch (error: unknown) {
        if (attempt >= ENQUEUE_MAXIMUM_TRIES) throw error;
        await new Promise<void>((resolve) => setTimeout(resolve, ENQUEUE_BACKOFF_MILLISECONDS * attempt));
      }
    }
  }
}
