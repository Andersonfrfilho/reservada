// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { postSaleMessages, postSaleOptOuts, reservations } from '@/infra/database/schema';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import type { Tenant, TenantsService } from '@/modules/tenants/tenants.service';
import type { EvolutionLinesService } from '@/modules/whatsapp/evolution/evolutionLines.service';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { parseSiteLocale } from '@/shared/i18n/siteLocales';
import { canonicalPhone } from '@/shared/text/formatters';

import { POST_SALE_MESSAGE_STATUS, POST_SALE_MILESTONES, POST_SALE_SEND_GAP_MS, SKIP_REASON, type PostSaleMilestone } from './postSale.constant';
import { milestoneRunAt } from './postSaleSchedule';
import { resolvePostSaleSettings } from './postSaleSettings';

const STAY_KINDS: ReadonlySet<string> = new Set(['lodging', 'event']);
const OPT_OUT_CONTEXT = 'post-sale-opt-out';
const OPT_OUT_LIFETIME_MS = 365 * 24 * 60 * 60_000;
// A milestone whose time passed long ago (the reservation was confirmed late) is not sent out of time.
const LATE_TOLERANCE_MS = 6 * 60 * 60_000;
const FORCE_MARK = 'force';

type ReservationRow = typeof reservations.$inferSelect;
type Dependencies = {
  readonly database: Database;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings' | 'findById'>;
  readonly botTexts: Pick<BotTextRenderer, 'renderBotText'>;
  readonly lines: Pick<EvolutionLinesService, 'sendFromLine'>;
  readonly scheduler: () => ReservationJobScheduler;
  readonly siteUrl: (path: string) => string;
  readonly signingSecret: string;
  readonly mealOffer?: (reservation: ReservationRow, tenant: Tenant, now: Date) => Promise<string | undefined>;
  readonly now?: (() => Date) | undefined;
  // The pause between two messages of a line; tests pass 0.
  readonly sendGapMs?: number | undefined;
};

export class NoConnectedLineError extends Error {
  constructor() {
    super('no connected post-sale line');
  }
}

export function phoneDigitsOf(phone: string): string {
  return canonicalPhone(phone.replace(/\D/g, ''));
}

// Post-sale on the Evolution lines (H8): every enabled milestone of a confirmed stay becomes a timer; the timer re-reads the stay and sends,
// skips (cancelled, dates moved, opted out) or retries (no line connected). The row per milestone is what the team sees.
export class PostSaleService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async syncReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const settings = resolvePostSaleSettings(await this.dependencies.tenantsService.getSiteSettings(params.tenantId));
    if (!settings.isEnabled) return;
    const row = await this.rowOf(params);
    if (!row || row.status !== 'confirmed' || !STAY_KINDS.has(row.kind)) return;
    const { timezone } = await this.dependencies.tenantsService.findById(params.tenantId);
    for (const milestone of POST_SALE_MILESTONES) {
      const milestoneSettings = settings.milestones[milestone];
      if (!milestoneSettings.isEnabled) continue;
      const runAt = milestoneRunAt({ milestone, settings: milestoneSettings, checkIn: row.checkIn, checkOut: row.checkOut, timeZone: timezone });
      if (runAt.getTime() < this.now().getTime() - LATE_TOLERANCE_MS) continue;
      await this.track({ row, milestone, runAt });
      await this.dependencies.scheduler().schedule({ kind: RESERVATION_JOB_KIND.POST_SALE, tenantId: params.tenantId, reservationId: row.id, runAt, suffix: `${milestone}:${runAt.getTime()}` });
    }
  }

  // The team sends a milestone again now (a failed one, or one the guest asked for).
  async resend(params: { readonly tenantId: string; readonly messageId: string }): Promise<void> {
    const [message] = await this.dependencies.database.select().from(postSaleMessages).where(and(eq(postSaleMessages.tenantId, params.tenantId), eq(postSaleMessages.id, params.messageId)));
    if (!message) return;
    await this.dependencies.database.update(postSaleMessages).set({ status: POST_SALE_MESSAGE_STATUS.SCHEDULED, reason: null, updatedAt: this.now() }).where(eq(postSaleMessages.id, message.id));
    await this.dependencies.scheduler().schedule({ kind: RESERVATION_JOB_KIND.POST_SALE, tenantId: params.tenantId, reservationId: message.reservationId, runAt: this.now(), suffix: `${message.milestone}:${FORCE_MARK}:${this.now().getTime()}` });
  }

  // The `post_sale` timer. Suffix = `<milestone>:<planned ms>` or `<milestone>:force:<ms>`.
  async run(params: { readonly tenantId: string; readonly reservationId: string; readonly suffix: string }): Promise<void> {
    const [milestoneText, mark] = params.suffix.split(':');
    const milestone = POST_SALE_MILESTONES.find((candidate) => candidate === milestoneText);
    if (!milestone) return;
    const isForced = mark === FORCE_MARK;
    const settings = resolvePostSaleSettings(await this.dependencies.tenantsService.getSiteSettings(params.tenantId));
    const row = await this.rowOf(params);
    if (!row) return;
    const tenant = await this.dependencies.tenantsService.findById(params.tenantId);
    const { timezone, name } = tenant;
    const plannedAt = milestoneRunAt({ milestone, settings: settings.milestones[milestone], checkIn: row.checkIn, checkOut: row.checkOut, timeZone: timezone });
    if (!isForced && String(plannedAt.getTime()) !== mark) return;
    const skip = await this.skipReason({ row, milestone, settings, isForced });
    if (skip) return this.mark({ row, milestone, status: POST_SALE_MESSAGE_STATUS.SKIPPED, reason: skip });
    const mealOffer = milestone === 'before_check_in' ? await this.dependencies.mealOffer?.(row, tenant, this.now()).catch(() => undefined) : undefined;
    const text = await this.compose({ row, milestone, companyName: name, couponCode: settings.returnCouponCode, reviewUrl: (await this.dependencies.tenantsService.getSiteSettings(params.tenantId)).reviewUrl ?? '', mealOffer });
    const sent = await this.dependencies.lines.sendFromLine({ tenantId: params.tenantId, to: phoneDigitsOf(row.guestPhone), text, gapMs: this.dependencies.sendGapMs ?? POST_SALE_SEND_GAP_MS }).catch(() => undefined);
    if (!sent) {
      await this.mark({ row, milestone, status: POST_SALE_MESSAGE_STATUS.FAILED, reason: 'Nenhuma linha de pós-venda conectada ou a linha não enviou' });
      throw new NoConnectedLineError();
    }
    await this.mark({ row, milestone, status: POST_SALE_MESSAGE_STATUS.SENT, reason: null, lineId: sent.lineId });
  }

  async optOut(params: { readonly token: string }): Promise<boolean> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: OPT_OUT_CONTEXT, token: params.token, now: this.now().getTime() });
    const [tenantId, phone] = claims?.key.split(':') ?? [];
    if (!tenantId || !phone) return false;
    await this.dependencies.database.insert(postSaleOptOuts).values({ tenantId, phone }).onConflictDoNothing();
    return true;
  }

  private async skipReason(params: { readonly row: ReservationRow; readonly milestone: PostSaleMilestone; readonly settings: ReturnType<typeof resolvePostSaleSettings>; readonly isForced: boolean }): Promise<string | undefined> {
    const { row, milestone, settings } = params;
    if (!settings.isEnabled) return SKIP_REASON.OFF;
    if (!params.isForced && !settings.milestones[milestone].isEnabled) return SKIP_REASON.DISABLED;
    if (row.status !== 'confirmed') return SKIP_REASON.NOT_CONFIRMED;
    const [optedOut] = await this.dependencies.database.select({ phone: postSaleOptOuts.phone }).from(postSaleOptOuts).where(and(eq(postSaleOptOuts.tenantId, row.tenantId), eq(postSaleOptOuts.phone, phoneDigitsOf(row.guestPhone))));
    if (optedOut) return SKIP_REASON.OPTED_OUT;
    const siteSettings = await this.dependencies.tenantsService.getSiteSettings(row.tenantId);
    if (milestone === 'review' && !siteSettings.reviewUrl) return SKIP_REASON.NO_REVIEW_LINK;
    if (milestone === 'return_coupon' && settings.returnCouponCode === '') return SKIP_REASON.NO_COUPON;
    return undefined;
  }

  private async compose(params: { readonly row: ReservationRow; readonly milestone: PostSaleMilestone; readonly companyName: string; readonly couponCode: string; readonly reviewUrl: string; readonly mealOffer: string | undefined }): Promise<string> {
    const { row } = params;
    const locale = parseSiteLocale(row.locale);
    const formatDate = (isoDate: string | null) => (isoDate ? new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${isoDate}T12:00:00Z`)) : '');
    const variables = {
      guestFirstName: row.guestName.split(' ')[0] ?? row.guestName, companyName: params.companyName, checkInDate: formatDate(row.checkIn), checkOutDate: formatDate(row.checkOut),
      reservationCode: row.code, guestAreaUrl: this.dependencies.siteUrl('/conta'), reviewUrl: params.reviewUrl, couponCode: params.couponCode,
      optOutUrl: this.dependencies.siteUrl(`/nao-receber?t=${this.optOutToken({ tenantId: row.tenantId, phone: phoneDigitsOf(row.guestPhone) })}`),
    };
    const [body, footer] = await Promise.all([
      this.dependencies.botTexts.renderBotText({ tenantId: row.tenantId, key: `post_sale_${params.milestone}`, variables, locale }),
      this.dependencies.botTexts.renderBotText({ tenantId: row.tenantId, key: 'post_sale_opt_out', variables, locale }),
    ]);
    return [body, params.mealOffer, footer].filter(Boolean).join('\n\n');
  }

  private optOutToken(params: { readonly tenantId: string; readonly phone: string }): string {
    return createMediaToken({ secret: this.dependencies.signingSecret, context: OPT_OUT_CONTEXT, claims: { key: `${params.tenantId}:${params.phone}`, disposition: 'inline', expiresAt: this.now().getTime() + OPT_OUT_LIFETIME_MS } });
  }

  private async track(params: { readonly row: ReservationRow; readonly milestone: PostSaleMilestone; readonly runAt: Date }): Promise<void> {
    await this.dependencies.database.insert(postSaleMessages).values({ tenantId: params.row.tenantId, reservationId: params.row.id, milestone: params.milestone, scheduledFor: params.runAt, status: POST_SALE_MESSAGE_STATUS.SCHEDULED })
      .onConflictDoUpdate({ target: [postSaleMessages.reservationId, postSaleMessages.milestone], set: { scheduledFor: params.runAt, updatedAt: this.now() }, setWhere: eq(postSaleMessages.status, POST_SALE_MESSAGE_STATUS.SCHEDULED) });
  }

  private async mark(params: { readonly row: ReservationRow; readonly milestone: PostSaleMilestone; readonly status: string; readonly reason: string | null; readonly lineId?: string }): Promise<void> {
    await this.dependencies.database.update(postSaleMessages).set({
      status: params.status, reason: params.reason, updatedAt: this.now(), ...(params.lineId ? { lineId: params.lineId, sentAt: this.now() } : {}),
    }).where(and(eq(postSaleMessages.reservationId, params.row.id), eq(postSaleMessages.milestone, params.milestone)));
  }

  private async rowOf(params: { readonly tenantId: string; readonly reservationId: string }): Promise<ReservationRow | undefined> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    return row;
  }
}
