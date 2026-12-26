// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { paymentWebhookEvents } from '@adatechnology/payment-module';
import { and, asc, eq, isNotNull, max } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelRoomLinks, companyStripeConnections, reservations } from '@/infra/database/schema';
import type { ChannelConnectionRow, ChannelConnectionService } from '@/modules/channels/channelConnection.service';
import { CHANNEL_CONNECTION_STATUS, CHANNEL_PROVIDER, type ChannelConnectionStatus } from '@/modules/channels/channelConnection.constant';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_PROVIDER, type PaymentConnectionTestStatus, type PaymentEnvironment } from '@/modules/payments/paymentConnection.constant';

import {
  INTEGRATION_PORTALS, PORTAL_RECEIVING_WINDOW_DAYS, PORTAL_STATE, PUSH_STATE, ROOM_NAMES_CACHE_MILLISECONDS, ROOM_NAMES_FAILURE_CACHE_MILLISECONDS, ROOM_NAMES_TIMEOUT_MILLISECONDS,
  type IntegrationPortal, type PortalState, type PushState,
} from './integrationsOverview.constant';
import type { ChannelIntegration, IntegrationsOverview, PaymentIntegration, PortalStatus, ProductIntegration } from './integrationsOverview.types';

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const PAYMENT_ERROR_MESSAGE: Readonly<Record<string, string>> = {
  [PAYMENT_CONNECTION_TEST_STATUS.REJECTED]: 'A Stripe recusou a chave secreta. Gere uma nova chave e salve de novo.',
  [PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE]: 'A Stripe não respondeu no último teste. Teste de novo em instantes.',
};

type RoomNames = ReadonlyMap<string, string>;
type Dependencies = {
  readonly database: Database;
  readonly packages: Pick<PackagesService, 'list'>;
  readonly connections: Pick<ChannelConnectionService, 'listRooms'>;
  readonly now?: () => Date;
};

// Reads only our own tables (the Beds24 room names are the one exception: cached for an hour and given up on after a short wait), so the page is there when a provider is down.
export class IntegrationsOverviewService {
  private readonly roomNames = new Map<string, { readonly until: number; readonly names: RoomNames }>();
  private readonly now: () => Date;

  constructor(private readonly dependencies: Dependencies) {
    this.now = dependencies.now ?? (() => new Date());
  }

  async getOverview(tenantId: string): Promise<IntegrationsOverview> {
    const [payment, channelRows] = await Promise.all([this.loadPayment(tenantId), this.loadChannelRows(tenantId)]);
    const products = await this.loadProducts({ tenantId, rows: channelRows });
    const channels = channelRows.length > 0 ? this.describeChannels({ rows: channelRows, products }) : { isConnected: false as const };
    return { payment, channels, products };
  }

  private async loadPayment(tenantId: string): Promise<PaymentIntegration> {
    const { database } = this.dependencies;
    const [row] = await database.select().from(companyStripeConnections).where(eq(companyStripeConnections.tenantId, tenantId));
    if (!row) return { isConnected: false };
    const [received] = await database.select({ lastAt: max(paymentWebhookEvents.receivedAt) }).from(paymentWebhookEvents).where(eq(paymentWebhookEvents.tenantKey, tenantId));
    const lastTestStatus = row.lastTestStatus as PaymentConnectionTestStatus | null;
    return {
      isConnected: true, provider: PAYMENT_PROVIDER.STRIPE, environment: row.environment as PaymentEnvironment, hasWebhookToken: row.sealedWebhookSecret !== null,
      lastTestStatus, lastTestedAt: row.lastTestedAt?.toISOString() ?? null, lastWebhookAt: received?.lastAt?.toISOString() ?? null,
      errorMessage: lastTestStatus ? PAYMENT_ERROR_MESSAGE[lastTestStatus] ?? null : null,
    };
  }

  private loadChannelRows(tenantId: string): Promise<ChannelConnectionRow[]> {
    return this.dependencies.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId)).orderBy(asc(channelConnections.createdAt), asc(channelConnections.id));
  }

  private describeChannels(params: { readonly rows: readonly ChannelConnectionRow[]; readonly products: readonly ProductIntegration[] }): ChannelIntegration {
    const connections = params.rows.map((row) => ({
      id: row.id, propertyId: row.propertyId, status: row.status as ChannelConnectionStatus, lastPushAt: row.lastPushAt?.toISOString() ?? null,
      lastPullAt: row.lastPullAt?.toISOString() ?? null, lastError: row.lastError, lastErrorAt: row.lastErrorAt?.toISOString() ?? null, linkedProductCount: params.products.filter((product) => product.room?.propertyId === row.propertyId).length,
    }));
    return { isConnected: true, provider: CHANNEL_PROVIDER.BEDS24, connections, linkedProductCount: params.products.filter((product) => product.room !== null).length };
  }

  private async loadProducts(params: { readonly tenantId: string; readonly rows: readonly ChannelConnectionRow[] }): Promise<ProductIntegration[]> {
    const { tenantId, rows } = params;
    const [items, links, bookings] = await Promise.all([
      this.dependencies.packages.list({ tenantId, onlyActive: true, category: 'lodging' }),
      this.dependencies.database.select({ packageId: channelRoomLinks.packageId, connectionId: channelRoomLinks.connectionId, roomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId)),
      this.loadLastBookings(tenantId),
    ]);
    const linkOfPackage = new Map(links.map((link) => [link.packageId, link]));
    const linkedRows = rows.filter((row) => links.some((link) => link.connectionId === row.id));
    const namesOfConnection = new Map(await Promise.all(linkedRows.map(async (row) => [row.id, await this.loadRoomNames(row)] as const)));
    return items.map((item) => {
      const link = linkOfPackage.get(item.id);
      const row = rows.find((candidate) => candidate.id === link?.connectionId);
      const isLinked = row !== undefined;
      return {
        packageId: item.id, name: item.name, room: link && row ? { id: link.roomId, name: namesOfConnection.get(row.id)?.get(link.roomId) ?? null, propertyId: row.propertyId } : null,
        lastPush: this.describePush(row),
        priceMismatchCount: row?.lastPushSummary?.priceMismatches.filter((entry) => entry.packageId === item.id).length ?? 0,
        unpricedArrivalCount: row?.lastPushSummary?.unpricedArrivals.filter((entry) => entry.packageId === item.id).length ?? 0,
        portals: this.describePortals({ isLinked, lastBookings: bookings.get(item.id) }),
      };
    });
  }

  private describePush(row: ChannelConnectionRow | undefined): { readonly state: PushState; readonly at: string | null } {
    if (!row) return { state: PUSH_STATE.NOT_LINKED, at: null };
    if (!row.lastPushAt) return { state: PUSH_STATE.NEVER, at: null };
    return { state: row.status === CHANNEL_CONNECTION_STATUS.ERROR ? PUSH_STATE.ERROR : PUSH_STATE.OK, at: row.lastPushAt.toISOString() };
  }

  private describePortals(params: { readonly isLinked: boolean; readonly lastBookings: ReadonlyMap<string, Date> | undefined }): Record<IntegrationPortal, PortalStatus> {
    const limit = this.now().getTime() - PORTAL_RECEIVING_WINDOW_DAYS * DAY_MILLISECONDS;
    const statusOf = (portal: IntegrationPortal): PortalStatus => {
      const last = params.lastBookings?.get(portal);
      const state: PortalState = !params.isLinked ? PORTAL_STATE.NOT_LINKED : last && last.getTime() >= limit ? PORTAL_STATE.RECEIVING : PORTAL_STATE.NO_BOOKINGS_YET;
      return { state, lastBookingAt: last?.toISOString() ?? null };
    };
    return Object.fromEntries(INTEGRATION_PORTALS.map((portal) => [portal, statusOf(portal)])) as Record<IntegrationPortal, PortalStatus>;
  }

  // packageId → portal → most recent reservation received from that portal.
  private async loadLastBookings(tenantId: string): Promise<Map<string, Map<string, Date>>> {
    const rows = await this.dependencies.database.select({ packageId: reservations.packageId, portal: reservations.externalChannel, lastAt: max(reservations.createdAt) }).from(reservations)
      .where(and(eq(reservations.tenantId, tenantId), eq(reservations.channel, 'ota'), eq(reservations.externalSource, CHANNEL_PROVIDER.BEDS24), isNotNull(reservations.packageId), isNotNull(reservations.externalChannel)))
      .groupBy(reservations.packageId, reservations.externalChannel);
    const result = new Map<string, Map<string, Date>>();
    for (const row of rows) {
      if (!row.packageId || !row.portal || !row.lastAt) continue;
      const byPortal = result.get(row.packageId) ?? new Map<string, Date>();
      byPortal.set(row.portal, row.lastAt);
      result.set(row.packageId, byPortal);
    }
    return result;
  }

  private async loadRoomNames(row: ChannelConnectionRow): Promise<RoomNames> {
    const cached = this.roomNames.get(row.id);
    const nowMilliseconds = this.now().getTime();
    if (cached && cached.until > nowMilliseconds) return cached.names;
    try {
      const timeout = new Promise<never>((_resolve, reject) => { setTimeout(() => reject(new Error('room names timeout')), ROOM_NAMES_TIMEOUT_MILLISECONDS); });
      const rooms = await Promise.race([this.dependencies.connections.listRooms({ tenantId: row.tenantId, connectionId: row.id }), timeout]);
      const names = new Map(rooms.map((room) => [room.externalRoomId, room.name]));
      this.roomNames.set(row.id, { until: nowMilliseconds + ROOM_NAMES_CACHE_MILLISECONDS, names });
      return names;
    } catch {
      // Beds24 is down or slow: keep the last names we had (or none) and do not ask again for a few minutes.
      const names = cached?.names ?? new Map<string, string>();
      this.roomNames.set(row.id, { until: nowMilliseconds + ROOM_NAMES_FAILURE_CACHE_MILLISECONDS, names });
      return names;
    }
  }
}

