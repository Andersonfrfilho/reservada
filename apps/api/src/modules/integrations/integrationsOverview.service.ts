// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { paymentWebhookEvents } from '@adatechnology/payment-module';
import { and, eq, isNotNull, max } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelRoomLinks, companyPaymentConnections, reservations } from '@/infra/database/schema';
import type { ChannelConnectionRow, ChannelConnectionService } from '@/modules/channels/channelConnection.service';
import { CHANNEL_CONNECTION_STATUS, CHANNEL_PROVIDER, type ChannelConnectionStatus } from '@/modules/channels/channelConnection.constant';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { PAYMENT_CONNECTION_TEST_STATUS, type PaymentConnectionTestStatus, type PaymentEnvironment, type PaymentProviderName } from '@/modules/payments/paymentConnection.constant';

import {
  INTEGRATION_PORTALS, PORTAL_RECEIVING_WINDOW_DAYS, PORTAL_STATE, PUSH_STATE, ROOM_NAMES_CACHE_MILLISECONDS, ROOM_NAMES_FAILURE_CACHE_MILLISECONDS, ROOM_NAMES_TIMEOUT_MILLISECONDS,
  type IntegrationPortal, type PortalState, type PushState,
} from './integrationsOverview.constant';
import type { ChannelIntegration, IntegrationsOverview, PaymentIntegration, PortalStatus, ProductIntegration } from './integrationsOverview.types';

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const PAYMENT_ERROR_MESSAGE: Readonly<Record<string, string>> = {
  [PAYMENT_CONNECTION_TEST_STATUS.REJECTED]: 'O Asaas recusou a chave de API. Gere uma nova chave e salve de novo.',
  [PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE]: 'O Asaas não respondeu no último teste. Teste de novo em instantes.',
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
    const [payment, channelRow] = await Promise.all([this.loadPayment(tenantId), this.loadChannelRow(tenantId)]);
    const products = await this.loadProducts({ tenantId, row: channelRow });
    const channels = channelRow ? this.describeChannel({ row: channelRow, linkedProductCount: products.filter((product) => product.room !== null).length }) : { isConnected: false as const };
    return { payment, channels, products };
  }

  private async loadPayment(tenantId: string): Promise<PaymentIntegration> {
    const { database } = this.dependencies;
    const [row] = await database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    if (!row) return { isConnected: false };
    const [received] = await database.select({ lastAt: max(paymentWebhookEvents.receivedAt) }).from(paymentWebhookEvents).where(eq(paymentWebhookEvents.tenantKey, tenantId));
    const lastTestStatus = row.lastTestStatus as PaymentConnectionTestStatus | null;
    return {
      isConnected: true, provider: row.provider as PaymentProviderName, environment: row.environment as PaymentEnvironment, hasWebhookToken: row.sealedWebhookToken !== null,
      lastTestStatus, lastTestedAt: row.lastTestedAt?.toISOString() ?? null, lastWebhookAt: received?.lastAt?.toISOString() ?? null,
      errorMessage: lastTestStatus ? PAYMENT_ERROR_MESSAGE[lastTestStatus] ?? null : null,
    };
  }

  private async loadChannelRow(tenantId: string): Promise<ChannelConnectionRow | undefined> {
    const [row] = await this.dependencies.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    return row;
  }

  private describeChannel(params: { readonly row: ChannelConnectionRow; readonly linkedProductCount: number }): ChannelIntegration {
    const { row } = params;
    return {
      isConnected: true, provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId, status: row.status as ChannelConnectionStatus, lastPushAt: row.lastPushAt?.toISOString() ?? null,
      lastPullAt: row.lastPullAt?.toISOString() ?? null, lastError: row.lastError, lastErrorAt: row.lastErrorAt?.toISOString() ?? null, linkedProductCount: params.linkedProductCount,
    };
  }

  private async loadProducts(params: { readonly tenantId: string; readonly row: ChannelConnectionRow | undefined }): Promise<ProductIntegration[]> {
    const { tenantId, row } = params;
    const [items, links, bookings] = await Promise.all([
      this.dependencies.packages.list({ tenantId, onlyActive: true, category: 'lodging' }),
      this.dependencies.database.select({ packageId: channelRoomLinks.packageId, roomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId)),
      this.loadLastBookings(tenantId),
    ]);
    const roomOfPackage = new Map(links.map((link) => [link.packageId, link.roomId]));
    const names = row && links.length > 0 ? await this.loadRoomNames(tenantId) : new Map<string, string>();
    return items.map((item) => {
      const roomId = roomOfPackage.get(item.id);
      return {
        packageId: item.id, name: item.name, room: roomId ? { id: roomId, name: names.get(roomId) ?? null } : null,
        lastPush: this.describePush({ row, isLinked: roomId !== undefined }),
        priceMismatchCount: row?.lastPushSummary?.priceMismatches.filter((entry) => entry.packageId === item.id).length ?? 0,
        unpricedArrivalCount: row?.lastPushSummary?.unpricedArrivals.filter((entry) => entry.packageId === item.id).length ?? 0,
        portals: this.describePortals({ isLinked: roomId !== undefined, lastBookings: bookings.get(item.id) }),
      };
    });
  }

  private describePush(params: { readonly row: ChannelConnectionRow | undefined; readonly isLinked: boolean }): { readonly state: PushState; readonly at: string | null } {
    const { row } = params;
    if (!row || !params.isLinked) return { state: PUSH_STATE.NOT_LINKED, at: null };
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

  private async loadRoomNames(tenantId: string): Promise<RoomNames> {
    const cached = this.roomNames.get(tenantId);
    const nowMilliseconds = this.now().getTime();
    if (cached && cached.until > nowMilliseconds) return cached.names;
    try {
      const timeout = new Promise<never>((_resolve, reject) => { setTimeout(() => reject(new Error('room names timeout')), ROOM_NAMES_TIMEOUT_MILLISECONDS); });
      const rooms = await Promise.race([this.dependencies.connections.listRooms(tenantId), timeout]);
      const names = new Map(rooms.map((room) => [room.externalRoomId, room.name]));
      this.roomNames.set(tenantId, { until: nowMilliseconds + ROOM_NAMES_CACHE_MILLISECONDS, names });
      return names;
    } catch {
      // Beds24 is down or slow: keep the last names we had (or none) and do not ask again for a few minutes.
      const names = cached?.names ?? new Map<string, string>();
      this.roomNames.set(tenantId, { until: nowMilliseconds + ROOM_NAMES_FAILURE_CACHE_MILLISECONDS, names });
      return names;
    }
  }
}

