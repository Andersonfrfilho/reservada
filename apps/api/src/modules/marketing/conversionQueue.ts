// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, contacts, marketingConversionJobs, reservations } from '@/infra/database/schema';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import type { Tenant } from '@/modules/tenants/tenants.service';
import type { MarketingEvent } from '@/modules/tenants/shared/marketingEvents.constant';
import { backoffSeconds } from '@/modules/whatsapp/resilience/outboundFailure';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import {
  CONVERSION_BACKOFF_BASE_SECONDS, CONVERSION_BACKOFF_CAP_SECONDS, CONVERSION_ENTITY, CONVERSION_FAILED_NOTICE_MESSAGE, CONVERSION_FAILED_NOTICE_TITLE, CONVERSION_FAILURE,
  CONVERSION_IDLE_WAIT_MS, CONVERSION_LEASE_SECONDS, CONVERSION_MAXIMUM_ATTEMPTS, CONVERSION_STATUS, type ConversionEntityKind, type ConversionFailureCode,
} from './marketing.constant';
import { buildMetaServerEvent, MetaConversionsError, type MetaConversionsClient } from './metaConversions';

const logger = createLogger('marketing.conversions');

export type ConversionQueueDependencies = {
  readonly database: Database;
  readonly client: MetaConversionsClient;
  readonly loadTenant: (tenantId: string) => Promise<Tenant>;
  readonly notifyStaff: NotifyStaff;
  // Undefined = the feature is off: nothing is enqueued and nothing leaves the server.
  readonly accessToken: string | undefined;
  readonly testEventCode?: string | undefined;
  // The site's public address (event_source_url).
  readonly siteUrl: string;
};

export type EnqueueConversionParams = {
  readonly tenant: Tenant;
  readonly eventId: string;
  readonly eventName: MarketingEvent;
  readonly entityKind: ConversionEntityKind;
  readonly entityId: string;
  readonly metaBrowserId?: string | undefined;
  readonly metaClickId?: string | undefined;
};

type ClaimedJob = { readonly id: string; readonly tenantId: string; readonly eventId: string; readonly eventName: MarketingEvent; readonly entityKind: ConversionEntityKind; readonly entityId: string; readonly metaBrowserId: string | null; readonly metaClickId: string | null; readonly eventTime: Date; readonly attempts: number };

// Meta Conversions API as a durable queue: enqueued right after the booking commits (see SiteConversionRecorder), retried with backoff by the worker, one send per event id.
export class MarketingConversionQueue {
  private isRunning = false;
  private wakeUp: (() => void) | undefined;

  constructor(private readonly dependencies: ConversionQueueDependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  // Only with a token configured and the company's pixel id saved; the caller already checked the visitor's consent.
  async enqueue(params: EnqueueConversionParams): Promise<boolean> {
    if (this.dependencies.accessToken === undefined || !params.tenant.siteSettings.metaPixelId) return false;
    const rows = await this.database.insert(marketingConversionJobs).values({
      tenantId: params.tenant.id, eventId: params.eventId, eventName: params.eventName, entityKind: params.entityKind, entityId: params.entityId,
      metaBrowserId: params.metaBrowserId ?? null, metaClickId: params.metaClickId ?? null,
    }).onConflictDoNothing().returning({ id: marketingConversionJobs.id });
    return rows.length > 0;
  }

  async processNext(): Promise<boolean> {
    const job = await this.claim();
    if (!job) return false;
    await this.run(job);
    return true;
  }

  async drain(): Promise<void> {
    while (await this.processNext()) {
      // keeps going until no job is due
    }
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    void this.loop();
  }

  stop(): void {
    this.isRunning = false;
    this.wakeUp?.();
  }

  // Every claim counts as an attempt, so a job that crashes its handler (or its worker) still runs out of tries; the event id keeps Meta from counting a re-send twice.
  private async claim(): Promise<ClaimedJob | undefined> {
    const rows = await this.database.execute(sql`
      UPDATE marketing_conversion_jobs AS job
      SET status = ${CONVERSION_STATUS.SENDING}, attempts = job.attempts + 1, taken_until = now() + make_interval(secs => ${CONVERSION_LEASE_SECONDS})
      WHERE job.id = (
        SELECT candidate.id FROM marketing_conversion_jobs AS candidate
        WHERE (candidate.status = ${CONVERSION_STATUS.PENDING} AND candidate.next_attempt_at <= now())
           OR (candidate.status = ${CONVERSION_STATUS.SENDING} AND candidate.taken_until < now())
        ORDER BY candidate.next_attempt_at LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING job.id, job.tenant_id AS "tenantId", job.event_id AS "eventId", job.event_name AS "eventName", job.entity_kind AS "entityKind", job.entity_id AS "entityId",
        job.meta_browser_id AS "metaBrowserId", job.meta_click_id AS "metaClickId", job.event_time AS "eventTime", job.attempts`);
    const row = rows[0] as (Omit<ClaimedJob, 'eventTime'> & { eventTime: Date | string }) | undefined;
    return row ? { ...row, eventTime: new Date(row.eventTime) } : undefined;
  }

  // `job.attempts` already counts this try (the claim incremented it).
  private async run(job: ClaimedJob): Promise<void> {
    if (job.attempts > CONVERSION_MAXIMUM_ATTEMPTS) return this.fail({ job, code: CONVERSION_FAILURE.EXHAUSTED, shouldNotify: true });
    try {
      await this.send(job);
    } catch (error: unknown) {
      logger.warn('conversion not sent', { jobId: job.id, attempts: job.attempts, error: describeError(error) });
      const isTemporary = !(error instanceof MetaConversionsError) || error.isTemporary;
      if (isTemporary && job.attempts < CONVERSION_MAXIMUM_ATTEMPTS) return this.scheduleRetry(job);
      await this.fail({ job, code: isTemporary ? CONVERSION_FAILURE.EXHAUSTED : CONVERSION_FAILURE.REJECTED, shouldNotify: true });
    }
  }

  private async send(job: ClaimedJob): Promise<void> {
    const { accessToken, testEventCode } = this.dependencies;
    const tenant = await this.dependencies.loadTenant(job.tenantId).catch(() => undefined);
    const pixelId = tenant?.siteSettings.metaPixelId;
    if (accessToken === undefined || !pixelId) return this.fail({ job, code: CONVERSION_FAILURE.NOT_CONFIGURED, shouldNotify: false });
    const contact = await this.loadContact(job);
    if (contact === undefined) return this.fail({ job, code: CONVERSION_FAILURE.ENTITY_MISSING, shouldNotify: false });
    await this.dependencies.client.send({
      pixelId, accessToken, testEventCode,
      event: buildMetaServerEvent({ eventId: job.eventId, eventName: job.eventName, eventTime: job.eventTime, sourceUrl: this.dependencies.siteUrl, email: contact.email, phone: contact.phone, browserId: job.metaBrowserId, clickId: job.metaClickId }),
    });
    await this.database.update(marketingConversionJobs).set({ status: CONVERSION_STATUS.DONE, takenUntil: null, lastError: null, finishedAt: sql`now()` }).where(eq(marketingConversionJobs.id, job.id));
  }

  private async loadContact(job: ClaimedJob): Promise<{ readonly email: string | null; readonly phone: string | null } | undefined> {
    if (job.entityKind === CONVERSION_ENTITY.RESERVATION) {
      const [row] = await this.database.select({ email: reservations.guestEmail, phone: reservations.guestPhone }).from(reservations)
        .where(and(eq(reservations.tenantId, job.tenantId), eq(reservations.id, job.entityId)));
      return row;
    }
    const [row] = await this.database.select({ email: advanceOrders.guestEmail, phone: contacts.phone }).from(advanceOrders)
      .innerJoin(contacts, eq(contacts.id, advanceOrders.contactId)).where(and(eq(advanceOrders.tenantId, job.tenantId), eq(advanceOrders.id, job.entityId)));
    return row;
  }

  private async scheduleRetry(job: ClaimedJob): Promise<void> {
    const delay = backoffSeconds({ attempts: job.attempts, baseSeconds: CONVERSION_BACKOFF_BASE_SECONDS, capSeconds: CONVERSION_BACKOFF_CAP_SECONDS });
    await this.database.update(marketingConversionJobs)
      .set({ status: CONVERSION_STATUS.PENDING, nextAttemptAt: sql`now() + make_interval(secs => ${delay})`, takenUntil: null, lastError: CONVERSION_FAILURE.TEMPORARY })
      .where(eq(marketingConversionJobs.id, job.id));
  }

  private async fail(params: { readonly job: ClaimedJob; readonly code: ConversionFailureCode; readonly shouldNotify: boolean }): Promise<void> {
    const { job, code } = params;
    await this.database.update(marketingConversionJobs)
      .set({ status: CONVERSION_STATUS.FAILED, lastError: code, takenUntil: null, finishedAt: sql`now()` }).where(eq(marketingConversionJobs.id, job.id));
    if (!params.shouldNotify) return;
    await this.dependencies.notifyStaff({
      tenantId: job.tenantId, category: STAFF_NOTIFICATION_CATEGORY.DELIVERY, title: CONVERSION_FAILED_NOTICE_TITLE, message: CONVERSION_FAILED_NOTICE_MESSAGE,
      link: PANEL_LINK.DELIVERY_HISTORY, dedupeKey: `conversion-failed:${job.id}`,
    }).catch(() => undefined);
  }

  private async loop(): Promise<void> {
    while (this.isRunning) {
      const hasProcessed = await this.processNext().catch((error: unknown) => {
        logger.error('conversion worker tick failed', { error: describeError(error) });
        return false;
      });
      if (!hasProcessed) await new Promise<void>((resolve) => {
        this.wakeUp = resolve;
        setTimeout(resolve, CONVERSION_IDLE_WAIT_MS);
      });
    }
  }
}
