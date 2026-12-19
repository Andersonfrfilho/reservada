// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { CHANNEL_SYNC_ERROR_CODES, ChannelSyncError, type ChannelRoom, type ChannelSyncPort } from '@adatechnology/scheduling-contracts';
import type { FetchLike } from '@adatechnology/beds24-channel-provider';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelRoomLinks } from '@/infra/database/schema';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';

import {
  CHANNEL_CONNECTION_STATUS, CHANNEL_PROVIDER, CHANNEL_TEST_STATUS, CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES, type ChannelConnectionStatus, type ChannelTestStatus,
} from './channelConnection.constant';
import { ChannelConnectionInvalidError, ChannelConnectionNotConfiguredError } from './channelConnection.errors';
import type { ChannelConnectionSummary, ChannelRoomLinkView, ChannelTestOutcome, ConnectChannelParams, SaveChannelLinksParams, SavePortalPricingParams, TestChannelParams } from './channelConnection.types';
import type { ChannelConnectionVault } from './channelConnectionVault';
import { exchangeInviteCode, type ChannelContentSender, type ChannelProviderFactory, type ChannelRoomCreator } from './channelProviderFactory';
import { mergePortalCommissions } from './channelPricing';
import { requestChannelPush } from './channelPushSignal';
import { createBeds24Rooms, updateBeds24RoomContent } from './beds24RoomCreator';
import { buildRoomTexts } from './beds24RoomContent';
import { planRoomCreation, type ChannelRoomContentOutcome, type ChannelRoomCreationOutcome } from './channelRoomPlan';

export type ChannelConnectionRow = typeof channelConnections.$inferSelect;
export type OpenedChannel = { readonly row: ChannelConnectionRow; readonly provider: ChannelSyncPort };

function classifyFailure(error: unknown): ChannelTestStatus {
  if (!(error instanceof ChannelSyncError)) throw error;
  return error.code === CHANNEL_SYNC_ERROR_CODES.UNAUTHORIZED ? CHANNEL_TEST_STATUS.REJECTED : CHANNEL_TEST_STATUS.UNREACHABLE;
}

export class ChannelConnectionService {
  // One provider per company keeps the 24 h access token in memory instead of asking Beds24 for a new one on every tick.
  private readonly providers = new Map<string, { readonly stamp: number; readonly provider: ChannelSyncPort }>();
  // A second click while the first is still talking to Beds24 would create the rooms twice.
  private readonly creatingRooms = new Set<string>();

  constructor(
    private readonly database: Database,
    private readonly vault: ChannelConnectionVault,
    private readonly createProvider: ChannelProviderFactory,
    private readonly packages: Pick<PackagesService, 'list'>,
    private readonly providerFetch?: FetchLike,
    private readonly now: () => Date = () => new Date(),
    private readonly roomCreator?: ChannelRoomCreator,
    private readonly contentSender?: ChannelContentSender,
  ) {}

  async getSummary(tenantId: string): Promise<ChannelConnectionSummary> {
    const [row] = await this.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    if (!row) return { isConfigured: false };
    const links = await this.listLinks(tenantId);
    return {
      isConfigured: true, provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId, status: row.status as ChannelConnectionStatus,
      lastPushAt: row.lastPushAt?.toISOString() ?? null, lastPullAt: row.lastPullAt?.toISOString() ?? null, lastError: row.lastError, lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
      lastPushSummary: row.lastPushSummary, links,
      pricing: { markupBasisPoints: row.portalMarkupBasisPoints, commissions: mergePortalCommissions(row.portalCommissions) }, updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listLinks(tenantId: string): Promise<ChannelRoomLinkView[]> {
    const rows = await this.database.select({ packageId: channelRoomLinks.packageId, externalRoomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId));
    return rows;
  }

  // The markup reaches every nightly price on the portals, so a change asks for a push right away; the commission table is only a reference.
  async savePortalPricing(params: SavePortalPricingParams): Promise<ChannelConnectionSummary> {
    await this.database.transaction(async (transaction) => {
      const updated = await transaction.update(channelConnections)
        .set({ portalMarkupBasisPoints: params.markupBasisPoints, portalCommissions: params.commissions, updatedBy: params.actorId, updatedAt: this.now() })
        .where(eq(channelConnections.tenantId, params.tenantId)).returning({ tenantId: channelConnections.tenantId });
      if (updated.length === 0) throw new ChannelConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_PORTAL_PRICING_SAVED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, markupBasisPoints: params.markupBasisPoints, commissions: params.commissions },
      });
      await requestChannelPush({ database: transaction, tenantId: params.tenantId });
    });
    return this.getSummary(params.tenantId);
  }

  // The refresh token is sealed on arrival and never read back by any route.
  async connect(params: ConnectChannelParams): Promise<ChannelConnectionSummary> {
    const refreshToken = await this.resolveRefreshToken(params);
    const status = await this.probe({ refreshToken, propertyId: params.propertyId });
    if (status.status !== CHANNEL_TEST_STATUS.VALID) throw new ChannelConnectionInvalidError(status.status === CHANNEL_TEST_STATUS.REJECTED ? 'A Beds24 recusou o acesso. Confira o código da propriedade e gere um novo convite.' : 'A Beds24 não respondeu agora. Tente de novo em instantes.');
    const sealedRefreshToken = await this.vault.seal({ tenantId: params.tenantId, secret: refreshToken, field: 'refreshToken' });
    const webhookSecret = randomBytes(CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES).toString('base64url');
    const sealedWebhookSecret = await this.vault.seal({ tenantId: params.tenantId, secret: webhookSecret, field: 'webhookSecret' });
    const now = this.now();
    await this.database.transaction(async (transaction) => {
      await transaction.insert(channelConnections)
        .values({ tenantId: params.tenantId, provider: CHANNEL_PROVIDER.BEDS24, propertyId: params.propertyId, sealedRefreshToken, sealedWebhookSecret, updatedBy: params.actorId, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: channelConnections.tenantId,
          set: { propertyId: params.propertyId, sealedRefreshToken, status: CHANNEL_CONNECTION_STATUS.ACTIVE, lastError: null, lastErrorAt: null, nextPullAt: now, updatedBy: params.actorId, updatedAt: now },
        });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_SAVED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId: params.propertyId, usedInviteCode: params.inviteCode !== undefined },
      });
    });
    this.providers.delete(params.tenantId);
    return this.getSummary(params.tenantId);
  }

  // A read that changes nothing: lists the account's rooms. A candidate (token or invite code) is proven without being stored, and an invite code is single use, so it is exchanged only by `connect`.
  async testConnection(params: TestChannelParams): Promise<ChannelTestOutcome> {
    const outcome = params.refreshToken && params.propertyId !== undefined
      ? await this.probe({ refreshToken: params.refreshToken, propertyId: params.propertyId })
      : await this.probeStored(params.tenantId);
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_TESTED,
      targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, status: outcome.status, isCandidate: params.refreshToken !== undefined },
    });
    return outcome;
  }

  async remove(params: ActorParams): Promise<ChannelConnectionSummary> {
    await this.database.transaction(async (transaction) => {
      await transaction.delete(channelRoomLinks).where(eq(channelRoomLinks.tenantId, params.tenantId));
      const removed = await transaction.delete(channelConnections).where(eq(channelConnections.tenantId, params.tenantId)).returning({ propertyId: channelConnections.propertyId });
      if (removed.length === 0) throw new ChannelConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_REMOVED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24 },
      });
    });
    this.providers.delete(params.tenantId);
    return { isConfigured: false };
  }

  async listRooms(tenantId: string): Promise<readonly ChannelRoom[]> {
    const opened = await this.open(tenantId);
    if (!opened) throw new ChannelConnectionNotConfiguredError();
    return opened.provider.listRooms();
  }

  // Replaces the links as a whole: what is not in the list is unlinked (and stops being sold on the portals).
  async saveLinks(params: SaveChannelLinksParams): Promise<ChannelConnectionSummary> {
    const [rooms, items] = await Promise.all([this.listRooms(params.tenantId), this.packages.list({ tenantId: params.tenantId })]);
    const roomIds = new Set(rooms.map((room) => room.externalRoomId));
    const packageIds = new Set(items.map((item) => item.id));
    const details = [
      ...(new Set(params.links.map((link) => link.packageId)).size !== params.links.length ? [{ path: 'links', message: 'Cada unidade só pode ligar a um quarto' }] : []),
      ...(new Set(params.links.map((link) => link.externalRoomId)).size !== params.links.length ? [{ path: 'links', message: 'Cada quarto só pode ligar a uma unidade' }] : []),
      ...params.links.filter((link) => !packageIds.has(link.packageId)).map(() => ({ path: 'links', message: 'Unidade não encontrada' })),
      ...params.links.filter((link) => !roomIds.has(link.externalRoomId)).map(() => ({ path: 'links', message: 'Quarto não encontrado na Beds24' })),
    ];
    if (details.length > 0) throw new ChannelConnectionInvalidError('Confira as ligações entre unidades e quartos', details);
    await this.database.transaction(async (transaction) => {
      await transaction.delete(channelRoomLinks).where(eq(channelRoomLinks.tenantId, params.tenantId));
      if (params.links.length > 0) await transaction.insert(channelRoomLinks).values(params.links.map((link) => ({ tenantId: params.tenantId, packageId: link.packageId, externalRoomId: link.externalRoomId })));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_ROOM_LINKS_SAVED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, linkCount: params.links.length },
      });
    });
    return this.getSummary(params.tenantId);
  }

  // The button "Criar quartos na Beds24": every active lodging package (the category decides; events and the menu never go to the
  // portals) without a room gets one. A free room with the same name is linked instead of creating a twin (so a retry after
  // a half-finished click never duplicates), the rest are created in ONE call and linked by the ids Beds24 lists afterwards.
  // Links are only added: the ones already saved stay. Saving a link drops the push signal, so prices and dates follow.
  async createRoomsForUnits(params: ActorParams): Promise<ChannelRoomCreationOutcome> {
    if (this.creatingRooms.has(params.tenantId)) throw new ChannelConnectionInvalidError('Os quartos já estão sendo criados. Aguarde um instante.');
    this.creatingRooms.add(params.tenantId);
    try {
      return await this.createRoomsLocked(params);
    } finally {
      this.creatingRooms.delete(params.tenantId);
    }
  }

  private async createRoomsLocked(params: ActorParams): Promise<ChannelRoomCreationOutcome> {
    const credentials = await this.credentialsOf(params.tenantId);
    const [roomsBefore, units, links] = await Promise.all([this.listRooms(params.tenantId), this.packages.list({ tenantId: params.tenantId, category: 'lodging', onlyActive: true }), this.listLinks(params.tenantId)]);
    const lodging = units.filter((unit) => unit.category === 'lodging');
    const first = planRoomCreation({ units: lodging, rooms: roomsBefore, links });
    const toCreate = first.toCreate.map((unit) => ({ name: unit.name, maximumGuests: guestLimitOfPackage(unit) }));
    let newLinks = first.toLink;
    let unmatched: string[] = [];
    if (toCreate.length > 0) {
      const knownIds = new Set(roomsBefore.map((room) => room.externalRoomId));
      await this.createRooms({ ...credentials, rooms: toCreate });
      const roomsAfter = await this.listRooms(params.tenantId);
      const second = planRoomCreation({ units: lodging, rooms: roomsAfter.filter((room) => !knownIds.has(room.externalRoomId)), links: [...links, ...first.toLink] });
      newLinks = [...first.toLink, ...second.toLink];
      unmatched = second.toCreate.map((unit) => unit.id);
    }
    if (newLinks.length > 0) {
      await this.database.transaction(async (transaction) => {
        await transaction.insert(channelRoomLinks).values(newLinks.map((link) => ({ tenantId: params.tenantId, packageId: link.packageId, externalRoomId: link.externalRoomId })));
        await recordAudit({
          executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_ROOMS_CREATED,
          targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, createdCount: toCreate.length, linkedCount: newLinks.length },
        });
      });
    }
    return {
      createdCount: toCreate.length - unmatched.length, linkedExistingCount: first.toLink.length, alreadyLinkedCount: first.alreadyLinkedCount,
      unmatchedPackageIds: unmatched, summary: await this.getSummary(params.tenantId),
    };
  }

  // The button "Enviar textos dos quartos": the description, amenities, inclusions and notes of every linked lodging unit go to
  // its Beds24 room (what Airbnb receives with the sync type "Everything"). Only text; photos have no API and stay in the Beds24
  // panel. Idempotent: sending again writes the same texts, and a unit without a link is skipped.
  async sendRoomContent(params: ActorParams): Promise<ChannelRoomContentOutcome> {
    const credentials = await this.credentialsOf(params.tenantId);
    const [links, units] = await Promise.all([this.listLinks(params.tenantId), this.packages.list({ tenantId: params.tenantId, category: 'lodging', onlyActive: true })]);
    const byId = new Map(units.filter((unit) => unit.category === 'lodging').map((unit) => [unit.id, unit]));
    const rooms = links.flatMap((link) => {
      const unit = byId.get(link.packageId);
      return unit ? [{ externalRoomId: link.externalRoomId, texts: buildRoomTexts(unit) }] : [];
    });
    if (rooms.length > 0) {
      await (this.contentSender ?? ((sendParams) => updateBeds24RoomContent({ ...sendParams, providerFetch: this.providerFetch })))({ ...credentials, rooms });
      await recordAudit({
        executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_ROOM_CONTENT_SENT,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, roomCount: rooms.length },
      });
    }
    return { sentCount: rooms.length, skippedCount: byId.size - rooms.length };
  }

  private createRooms(params: Parameters<ChannelRoomCreator>[0]): Promise<void> {
    return this.roomCreator ? this.roomCreator(params) : createBeds24Rooms({ ...params, providerFetch: this.providerFetch });
  }

  private async credentialsOf(tenantId: string): Promise<{ readonly refreshToken: string; readonly propertyId: number }> {
    const [row] = await this.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    if (!row) throw new ChannelConnectionNotConfiguredError();
    return { refreshToken: await this.vault.open({ tenantId, sealed: row.sealedRefreshToken, field: 'refreshToken' }), propertyId: row.propertyId };
  }

  // The new secret appears only in this answer; the old one stops working at once.
  async generateWebhookSecret(params: ActorParams): Promise<string> {
    const webhookSecret = randomBytes(CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES).toString('base64url');
    const sealed = await this.vault.seal({ tenantId: params.tenantId, secret: webhookSecret, field: 'webhookSecret' });
    await this.database.transaction(async (transaction) => {
      const updated = await transaction.update(channelConnections).set({ sealedWebhookSecret: sealed, updatedBy: params.actorId, updatedAt: this.now() }).where(eq(channelConnections.tenantId, params.tenantId)).returning({ tenantId: channelConnections.tenantId });
      if (updated.length === 0) throw new ChannelConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_WEBHOOK_SECRET_GENERATED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24 },
      });
    });
    this.providers.delete(params.tenantId);
    return webhookSecret;
  }

  // The seam for push, pull and the webhook: the connection and its provider, or undefined when the company has none.
  async open(tenantId: string): Promise<OpenedChannel | undefined> {
    const [row] = await this.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    if (!row) return undefined;
    const stamp = row.updatedAt.getTime();
    const cached = this.providers.get(tenantId);
    if (cached && cached.stamp === stamp) return { row, provider: cached.provider };
    const [refreshToken, webhookSecret] = await Promise.all([
      this.vault.open({ tenantId, sealed: row.sealedRefreshToken, field: 'refreshToken' }),
      this.vault.open({ tenantId, sealed: row.sealedWebhookSecret, field: 'webhookSecret' }),
    ]);
    const provider = this.createProvider({ refreshToken, propertyId: row.propertyId, webhookSecret });
    this.providers.set(tenantId, { stamp, provider });
    return { row, provider };
  }

  private async resolveRefreshToken(params: ConnectChannelParams): Promise<string> {
    if (params.refreshToken) return params.refreshToken;
    if (params.inviteCode) return exchangeInviteCode({ inviteCode: params.inviteCode, providerFetch: this.providerFetch });
    throw new ChannelConnectionInvalidError('Informe o convite ou o refresh token da Beds24', [{ path: 'inviteCode', message: 'Informe o convite da Beds24' }]);
  }

  private async probeStored(tenantId: string): Promise<ChannelTestOutcome> {
    const opened = await this.open(tenantId);
    if (!opened) throw new ChannelConnectionNotConfiguredError();
    return this.run(opened.provider);
  }

  private probe(config: { readonly refreshToken: string; readonly propertyId: number }): Promise<ChannelTestOutcome> {
    return this.run(this.createProvider({ ...config, webhookSecret: randomBytes(CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES).toString('base64url') }));
  }

  private async run(provider: ChannelSyncPort): Promise<ChannelTestOutcome> {
    try {
      const rooms = await provider.listRooms();
      return { status: CHANNEL_TEST_STATUS.VALID, roomCount: rooms.length };
    } catch (error) {
      return { status: classifyFailure(error), roomCount: 0 };
    }
  }
}
