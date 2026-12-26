// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelInventoryUpdate } from '@adatechnology/scheduling-contracts';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelRoomLinks, type ChannelPushSummary } from '@/infra/database/schema';
import type { PackagesService, PackageView } from '@/modules/catalog/packages.service';
import { listBookedRangesBySpaces, type BookedRange } from '@/modules/reservations/bookedRanges.queries';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import { BUSINESS_TIME_ZONE, addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { CHANNEL_PUSH_WINDOW_DAYS, CHANNEL_SUMMARY_SAMPLE_SIZE } from './channelConnection.constant';
import type { ChannelConnectionService } from './channelConnection.service';
import { buildChannelInventory } from './channelInventory';
import type { ChannelConnectionRef, ChannelRoomPair } from './channelConnection.types';

export type ChannelPushOutcome =
  | { readonly kind: 'not_configured' }
  | { readonly kind: 'nothing_to_push' }
  | { readonly kind: 'pushed'; readonly summary: ChannelPushSummary; readonly rejected: readonly { readonly externalRoomId: string; readonly reason: string }[]; readonly credits: { readonly remaining: number; readonly resetsInSeconds: number } | undefined };

function nightsOf(ranges: readonly BookedRange[]): Set<string> {
  const nights = new Set<string>();
  for (const range of ranges) {
    for (let night = range.from; night < range.to; night = addDaysToIso({ isoDate: night, days: 1 })) nights.add(night);
  }
  return nights;
}

type Dependencies = {
  readonly database: Database;
  readonly connections: Pick<ChannelConnectionService, 'open'>;
  readonly packages: Pick<PackagesService, 'list'>;
  readonly now: () => Date;
};

// Builds what the portals should show for every unit linked to one property (today through a year ahead, from the one stay resolver the site uses) and sends it in ONE call for all its rooms.
export class ChannelPushService {
  constructor(private readonly dependencies: Dependencies) {}

  async push({ tenantId, connectionId }: ChannelConnectionRef): Promise<ChannelPushOutcome> {
    const { database, packages } = this.dependencies;
    const opened = await this.dependencies.connections.open({ tenantId, connectionId });
    if (!opened) return { kind: 'not_configured' };
    const links = await database.select({ packageId: channelRoomLinks.packageId, externalRoomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks).where(eq(channelRoomLinks.connectionId, connectionId));
    if (links.length === 0) return { kind: 'nothing_to_push' };
    const fromDate = readLocalClock({ now: this.dependencies.now(), timezone: BUSINESS_TIME_ZONE }).date;
    const untilDate = addDaysToIso({ isoDate: fromDate, days: CHANNEL_PUSH_WINDOW_DAYS });
    const [items, calendar, booked] = await Promise.all([
      packages.list({ tenantId }), loadStayCalendar({ executor: database, tenantId }), listBookedRangesBySpaces({ database, tenantId, from: fromDate, to: untilDate }),
    ]);
    const markupBasisPoints = opened.row.portalMarkupBasisPoints;
    const plans = links.flatMap((link) => this.planOf({ link, items, calendar, booked, fromDate, untilDate, markupBasisPoints }));
    if (plans.length === 0) return { kind: 'nothing_to_push' };
    const updates: ChannelInventoryUpdate[] = plans.map((plan) => ({ externalRoomId: plan.externalRoomId, days: plan.days }));
    const result = await opened.provider.pushInventory({ updates });
    return { kind: 'pushed', summary: summarize(plans), rejected: result.rejected, credits: result.credits };
  }

  private planOf(params: {
    readonly link: ChannelRoomPair; readonly items: readonly PackageView[]; readonly calendar: Awaited<ReturnType<typeof loadStayCalendar>>;
    readonly booked: readonly BookedRange[]; readonly fromDate: string; readonly untilDate: string; readonly markupBasisPoints: number;
  }) {
    const item = params.items.find((candidate) => candidate.id === params.link.packageId);
    if (!item) return [];
    const plan = buildChannelInventory({
      target: stayTargetOf(item), calendar: params.calendar, fromDate: params.fromDate, untilDate: params.untilDate,
      occupiedNights: nightsOf(params.booked.filter((range) => range.packageId === item.id)), basePriceCents: item.priceCents, markupBasisPoints: params.markupBasisPoints,
    });
    return [{ packageId: item.id, externalRoomId: params.link.externalRoomId, days: plan.days, mismatches: plan.priceMismatches, unpricedArrivals: plan.unpricedArrivals }];
  }
}

function summarize(plans: readonly { readonly packageId: string; readonly mismatches: readonly { readonly arrival: string; readonly nights: number; readonly productCents: number; readonly channelCents: number }[]; readonly unpricedArrivals: readonly string[] }[]): ChannelPushSummary {
  const mismatches = plans.flatMap((plan) => plan.mismatches.map((mismatch) => ({ packageId: plan.packageId, ...mismatch })));
  const unpriced = plans.flatMap((plan) => plan.unpricedArrivals.map((arrival) => ({ packageId: plan.packageId, arrival })));
  return {
    pushedRooms: plans.length, priceMismatchCount: mismatches.length, unpricedArrivalCount: unpriced.length,
    priceMismatches: mismatches.slice(0, CHANNEL_SUMMARY_SAMPLE_SIZE), unpricedArrivals: unpriced.slice(0, CHANNEL_SUMMARY_SAMPLE_SIZE),
  };
}
