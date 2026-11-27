// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, ne } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { addDaysToIso, describeIsoDate, readLocalClock } from '@/shared/time/dates';

import { listAddonsByReservation } from '@/modules/reservations/reservationAddons.queries';
import { isDemoPhoneNumber } from './demoRecipients';
import { DAILY_SUMMARY_HOUR, MAIL_TEMPLATE_KEY, REMINDER_DAYS_BEFORE, REVIEW_DAYS_AFTER_CHECKOUT } from './mail.constant';
import type { MailService } from './mail.service';
import { buildReservationListHtml, type ReservationListItem } from './mailLayout';
import { describeOccasion, type OccasionKind } from '@/shared/booking/welcome';

const logger = createLogger('mail-jobs');
const TICK_MILLISECONDS = 5 * 60_000;
const NO_ITEMS_TEXT = 'Nenhuma';

type ReservationRow = typeof reservations.$inferSelect;

const isReal = (row: ReservationRow): boolean => !isDemoPhoneNumber(row.guestPhone);

// Crib and welcome surprise for the team; the gender is never part of it.
function describeDetails(row: ReservationRow, addonLabels: readonly string[]): string {
  const parts: string[] = [];
  if (row.cribsNeeded > 0) parts.push(row.cribsNeeded === 1 ? 'berço' : `${row.cribsNeeded} berços`);
  const occasion = describeOccasion({ occasionKind: row.occasionKind as OccasionKind | null, occasionNote: row.occasionNote, occasionDate: row.occasionDate });
  if (occasion || row.lovesNote) parts.push(`Surpresa: ${[occasion, row.lovesNote ? `ama ${row.lovesNote}` : null].filter(Boolean).join(' · ')}`);
  if (addonLabels.length > 0) parts.push(`Opcionais: ${addonLabels.join(', ')}`);
  return parts.join(' · ');
}

type AddonLabels = ReadonlyMap<string, readonly string[]>;

function toListItem(row: ReservationRow, addons: AddonLabels): ReservationListItem {
  return { code: row.code, guestName: row.guestName, packageName: row.packageName, guests: row.guests, details: describeDetails(row, addons.get(row.id) ?? []) };
}

function describeLine(row: ReservationRow, addons: AddonLabels): string {
  const details = describeDetails(row, addons.get(row.id) ?? []);
  return `${row.code} · ${row.guestName} · ${row.packageName ?? 'Reserva'} · ${row.guests} pessoa(s)${details ? ` · ${details}` : ''}`;
}

// Runs on a timer, but every key is per reservation or per day: ticking twice (or restarting) sends nothing twice.
export class MailJobs {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly database: Database, private readonly mail: MailService, private readonly now: () => Date = () => new Date()) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.runDue().catch((error: unknown) => logger.warn('mail jobs failed', { error: describeError(error) })), TICK_MILLISECONDS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async runDue(): Promise<void> {
    const allTenants = await this.database.select().from(tenants);
    for (const tenant of allTenants) {
      const clock = readLocalClock({ now: this.now(), timezone: tenant.timezone });
      await this.sendReminders({ tenantId: tenant.id, today: clock.date });
      await this.sendReviewRequests({ tenantId: tenant.id, today: clock.date, hasReviewLink: Boolean(tenant.siteSettings.reviewUrl) });
      if (clock.minutesOfDay >= DAILY_SUMMARY_HOUR * 60) await this.sendDailySummary({ tenantId: tenant.id, today: clock.date });
    }
  }

  private async sendReminders(params: { readonly tenantId: string; readonly today: string }): Promise<void> {
    const rows = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'confirmed'), eq(reservations.checkIn, addDaysToIso({ isoDate: params.today, days: REMINDER_DAYS_BEFORE })),
    ));
    await Promise.allSettled(rows.map((row) => this.mail.sendGuestReservationMail({ tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_REMINDER, dedupeSuffix: 'reminder', buttons: 'location' })));
  }

  private async sendReviewRequests(params: { readonly tenantId: string; readonly today: string; readonly hasReviewLink: boolean }): Promise<void> {
    if (!params.hasReviewLink) return;
    const rows = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'confirmed'), eq(reservations.kind, 'lodging'),
      eq(reservations.checkOut, addDaysToIso({ isoDate: params.today, days: -REVIEW_DAYS_AFTER_CHECKOUT })),
    ));
    await Promise.allSettled(rows.map((row) => this.mail.sendGuestReservationMail({ tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_REVIEW_REQUEST, dedupeSuffix: 'review', buttons: 'review' })));
  }

  private async sendDailySummary(params: { readonly tenantId: string; readonly today: string }): Promise<void> {
    const confirmed = and(eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'confirmed'), ne(reservations.requestType, 'quote'));
    const arrivals = (await this.database.select().from(reservations).where(and(confirmed, eq(reservations.checkIn, params.today))).orderBy(asc(reservations.code))).filter(isReal);
    const departures = (await this.database.select().from(reservations).where(and(confirmed, eq(reservations.kind, 'lodging'), eq(reservations.checkOut, params.today))).orderBy(asc(reservations.code))).filter(isReal);
    if (arrivals.length === 0 && departures.length === 0) return;
    const chosen = await listAddonsByReservation({ executor: this.database, reservationIds: [...arrivals, ...departures].map((row) => row.id) });
    const addons: AddonLabels = new Map([...chosen].map(([reservationId, list]) => [reservationId, list.map((addon) => addon.label)]));
    await this.mail.sendStaffMail({
      tenantId: params.tenantId, templateKey: MAIL_TEMPLATE_KEY.STAFF_DAILY_SUMMARY, dedupeKey: `mail:daily:${params.tenantId}:${params.today}`,
      buttonLabel: 'Abrir no painel',
      variables: {
        dayLabel: describeIsoDate(params.today), arrivalsCount: String(arrivals.length), departuresCount: String(departures.length),
        arrivalsTableHtml: buildReservationListHtml(arrivals.map((row) => toListItem(row, addons))), departuresTableHtml: buildReservationListHtml(departures.map((row) => toListItem(row, addons))),
        arrivalsText: arrivals.map((row) => describeLine(row, addons)).join('\n') || NO_ITEMS_TEXT, departuresText: departures.map((row) => describeLine(row, addons)).join('\n') || NO_ITEMS_TEXT,
      },
    });
  }
}

