// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes, randomUUID } from 'node:crypto';

import { CHANNEL_SYNC_ERROR_CODES, ChannelSyncError, type ChannelRoom, type ChannelSyncPort } from '@adatechnology/scheduling-contracts';
import type { FetchLike } from '@adatechnology/beds24-channel-provider';
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelRoomLinks } from '@/infra/database/schema';
import type { PackageView, PackagesService } from '@/modules/catalog/packages.service';
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { AppError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import {
  CHANNEL_CONNECTION_STATUS, CHANNEL_PROVIDER, CHANNEL_TEST_STATUS, CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES, type ChannelConnectionStatus, type ChannelTestStatus,
} from './channelConnection.constant';
import { ChannelConnectionInvalidError, ChannelConnectionNotConfiguredError, ChannelConnectionNotFoundError } from './channelConnection.errors';
import type {
  ChannelConnectionRef, ChannelConnectionSummary, ChannelConnectionView, ChannelPropertyFailure, ChannelRoomLinkView, ChannelRoomsOutcome, ChannelTargetParams, ChannelTestOutcome,
  ConnectChannelParams, CreateChannelRoomsParams, SaveChannelLinksParams, SavePortalPricingParams, TestChannelParams,
} from './channelConnection.types';
import type { ChannelConnectionVault } from './channelConnectionVault';
import { describeChannelFailure } from './channelErrorMessages';
import { exchangeInviteCode, type ChannelContentSender, type ChannelProviderFactory, type ChannelRoomCreator } from './channelProviderFactory';
import { mergePortalCommissions } from './channelPricing';
import { requestChannelPush } from './channelPushSignal';
import { createBeds24Rooms, updateBeds24RoomContent } from './beds24RoomCreator';
import { buildRoomTexts } from './beds24RoomContent';
import { planRoomCreation, type ChannelRoomContentOutcome, type ChannelRoomCreationOutcome } from './channelRoomPlan';

const logger = createLogger('channel-connections');

export type ChannelConnectionRow = typeof channelConnections.$inferSelect;
export type OpenedChannel = { readonly row: ChannelConnectionRow; readonly provider: ChannelSyncPort };

function classifyFailure(error: unknown): ChannelTestStatus {
  if (!(error instanceof ChannelSyncError)) throw error;
  return error.code === CHANNEL_SYNC_ERROR_CODES.UNAUTHORIZED ? CHANNEL_TEST_STATUS.REJECTED : CHANNEL_TEST_STATUS.UNREACHABLE;
}

const UNREACHABLE_MESSAGE = 'A Beds24 não respondeu agora. Tente de novo em instantes.';

function describePropertyFailure(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return error instanceof ChannelSyncError && error.code === CHANNEL_SYNC_ERROR_CODES.UNAUTHORIZED ? describeChannelFailure(error).message : UNREACHABLE_MESSAGE;
}

const isSameLink = (left: ChannelRoomLinkView, right: ChannelRoomLinkView): boolean => left.packageId === right.packageId && left.connectionId === right.connectionId && left.externalRoomId === right.externalRoomId;

function viewOf(row: ChannelConnectionRow): ChannelConnectionView {
  return {
    id: row.id, provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId, status: row.status as ChannelConnectionStatus,
    lastPushAt: row.lastPushAt?.toISOString() ?? null, lastPullAt: row.lastPullAt?.toISOString() ?? null, lastError: row.lastError, lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
    lastPushSummary: row.lastPushSummary, updatedAt: row.updatedAt.toISOString(),
  };
}

type RoomCreationCounts = Pick<ChannelRoomCreationOutcome, 'createdCount' | 'linkedExistingCount' | 'alreadyLinkedCount' | 'unmatchedPackageIds'>;

export class ChannelConnectionService {
  // One provider per connection keeps the 24 h access token in memory instead of asking Beds24 for a new one on every tick.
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
    const rows = await this.listRows(tenantId);
    const [first] = rows;
    if (!first) return { isConfigured: false };
    return {
      isConfigured: true, connections: rows.map(viewOf), links: await this.listLinks(tenantId),
      pricing: { markupBasisPoints: first.portalMarkupBasisPoints, commissions: mergePortalCommissions(first.portalCommissions) },
    };
  }

  async listLinks(tenantId: string): Promise<ChannelRoomLinkView[]> {
    return this.database.select({ packageId: channelRoomLinks.packageId, connectionId: channelRoomLinks.connectionId, externalRoomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId));
  }

  private listRows(tenantId: string): Promise<ChannelConnectionRow[]> {
    return this.database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId)).orderBy(asc(channelConnections.createdAt), asc(channelConnections.id));
  }

  private async requireRows(tenantId: string): Promise<ChannelConnectionRow[]> {
    const rows = await this.listRows(tenantId);
    if (rows.length === 0) throw new ChannelConnectionNotConfiguredError();
    return rows;
  }

  // The connection a request means: the named one (only if it is this company's) or the only one there is.
  private async resolve(params: { readonly tenantId: string; readonly connectionId?: string | undefined }): Promise<ChannelConnectionRow> {
    const rows = await this.requireRows(params.tenantId);
    const row = params.connectionId ? rows.find((candidate) => candidate.id === params.connectionId) : rows[0];
    if (!row) throw new ChannelConnectionNotFoundError();
    if (!params.connectionId && rows.length > 1) throw new ChannelConnectionInvalidError('Escolha a propriedade da Beds24', [{ path: 'connectionId', message: 'Escolha a propriedade' }]);
    return row;
  }

  // Runs the same work on several properties without letting one hold the others. When all of them fail (always the case with a single one) the first error is thrown as it is.
  private async onEach<TResult>(params: { readonly rows: readonly ChannelConnectionRow[]; readonly run: (row: ChannelConnectionRow) => Promise<TResult> }): Promise<{ readonly results: TResult[]; readonly failures: ChannelPropertyFailure[] }> {
    const settled = await Promise.allSettled(params.rows.map(params.run));
    const results: TResult[] = [];
    const failures: ChannelPropertyFailure[] = [];
    let firstError: unknown;
    settled.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') { results.push(outcome.value); return; }
      const row = params.rows[index];
      if (!row) return;
      firstError ??= outcome.reason;
      logger.warn('channel call failed for a property', { tenantId: row.tenantId, connectionId: row.id, error: describeError(outcome.reason) });
      failures.push({ connectionId: row.id, propertyId: row.propertyId, message: describePropertyFailure(outcome.reason) });
    });
    if (failures.length > 0 && results.length === 0) throw firstError;
    return { results, failures };
  }

  // The markup reaches every nightly price on the portals, so a change asks for a push right away; the commission table is only a reference. Both are the company's: every property gets the same values.
  async savePortalPricing(params: SavePortalPricingParams): Promise<ChannelConnectionSummary> {
    await this.database.transaction(async (transaction) => {
      const updated = await transaction.update(channelConnections)
        .set({ portalMarkupBasisPoints: params.markupBasisPoints, portalCommissions: params.commissions, updatedBy: params.actorId, updatedAt: this.now() })
        .where(eq(channelConnections.tenantId, params.tenantId)).returning({ id: channelConnections.id });
      if (updated.length === 0) throw new ChannelConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_PORTAL_PRICING_SAVED,
        targetKind: 'channel_connection', targetId: params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, markupBasisPoints: params.markupBasisPoints, commissions: params.commissions },
      });
      await requestChannelPush({ database: transaction, tenantId: params.tenantId });
    });
    return this.getSummary(params.tenantId);
  }

  // Adds a property, or renews the access of one already connected (its links and webhook secret stay). The refresh token is sealed on arrival and never read back by any route.
  async connect(params: ConnectChannelParams): Promise<ChannelConnectionSummary> {
    const { tenantId, propertyId } = params;
    const refreshToken = await this.resolveRefreshToken(params);
    const status = await this.probe({ refreshToken, propertyId });
    if (status.status !== CHANNEL_TEST_STATUS.VALID) throw new ChannelConnectionInvalidError(status.status === CHANNEL_TEST_STATUS.REJECTED ? 'A Beds24 recusou o acesso. Confira o código da propriedade e gere um novo convite.' : UNREACHABLE_MESSAGE);
    const rows = await this.listRows(tenantId);
    const existing = rows.find((row) => row.propertyId === propertyId);
    const connectionId = existing?.id ?? randomUUID();
    const sealedRefreshToken = await this.vault.seal({ tenantId, connectionId, secret: refreshToken, field: 'refreshToken' });
    const sealedWebhookSecret = existing?.sealedWebhookSecret ?? await this.vault.seal({ tenantId, connectionId, secret: randomBytes(CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES).toString('base64url'), field: 'webhookSecret' });
    const now = this.now();
    await this.database.transaction(async (transaction) => {
      const saved = existing
        ? await transaction.update(channelConnections)
          .set({ sealedRefreshToken, status: CHANNEL_CONNECTION_STATUS.ACTIVE, lastError: null, lastErrorAt: null, nextPullAt: now, updatedBy: params.actorId, updatedAt: now })
          .where(eq(channelConnections.id, connectionId)).returning({ id: channelConnections.id })
        : await transaction.insert(channelConnections)
          .values({
            id: connectionId, tenantId, provider: CHANNEL_PROVIDER.BEDS24, propertyId, sealedRefreshToken, sealedWebhookSecret, updatedBy: params.actorId, createdAt: now, updatedAt: now,
            portalMarkupBasisPoints: rows[0]?.portalMarkupBasisPoints ?? 0, portalCommissions: rows[0]?.portalCommissions ?? null,
          })
          .onConflictDoNothing().returning({ id: channelConnections.id });
      // The same property added or removed at the same time by someone else: the secret just sealed belongs to no row.
      if (saved.length === 0) throw new ChannelConnectionInvalidError('A propriedade mudou enquanto era salva. Tente de novo.');
      await recordAudit({
        executor: transaction, tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_SAVED,
        targetKind: 'channel_connection', targetId: connectionId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId, usedInviteCode: params.inviteCode !== undefined, reusedAccess: params.fromConnectionId !== undefined },
      });
    });
    this.providers.delete(connectionId);
    return this.getSummary(tenantId);
  }

  // A read that changes nothing: lists the property's rooms. A candidate (token or invite code) is proven without being stored, and an invite code is single use, so it is exchanged only by `connect`.
  async testConnection(params: TestChannelParams): Promise<ChannelTestOutcome> {
    const { refreshToken, propertyId } = params;
    const candidate = refreshToken !== undefined && propertyId !== undefined ? { refreshToken, propertyId } : undefined;
    const row = candidate ? undefined : await this.resolve(params);
    const outcome = row ? await this.run((await this.openRow(row)).provider) : await this.probe(candidate ?? { refreshToken: '', propertyId: 0 });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_TESTED,
      targetKind: 'channel_connection', targetId: row?.id ?? params.tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, status: outcome.status, isCandidate: candidate !== undefined },
    });
    return outcome;
  }

  // The links of the property go with it (foreign key); the other properties are untouched.
  async remove(params: ChannelTargetParams): Promise<ChannelConnectionSummary> {
    const row = await this.resolve(params);
    await this.database.transaction(async (transaction) => {
      const removed = await transaction.delete(channelConnections).where(eq(channelConnections.id, row.id)).returning({ id: channelConnections.id });
      if (removed.length === 0) throw new ChannelConnectionNotFoundError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_CONNECTION_REMOVED,
        targetKind: 'channel_connection', targetId: row.id, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId },
      });
    });
    this.providers.delete(row.id);
    return this.getSummary(params.tenantId);
  }

  async listRooms(ref: ChannelConnectionRef): Promise<readonly ChannelRoom[]> {
    return (await this.openRow(await this.resolve(ref))).provider.listRooms();
  }

  async listAllRooms(tenantId: string): Promise<ChannelRoomsOutcome> {
    const { results, failures } = await this.onEach({
      rows: await this.requireRows(tenantId),
      run: async (row) => (await (await this.openRow(row)).provider.listRooms()).map((room) => ({ ...room, connectionId: row.id })),
    });
    return { rooms: results.flat(), failures };
  }

  // Replaces the links as a whole: what is not in the list is unlinked (and stops being sold on the portals). Beds24 is asked only about the
  // properties with a new link, so one that is down does not stop the owner from changing the others.
  async saveLinks(params: SaveChannelLinksParams): Promise<ChannelConnectionSummary> {
    const { tenantId } = params;
    const [rows, items, saved] = await Promise.all([this.requireRows(tenantId), this.packages.list({ tenantId }), this.listLinks(tenantId)]);
    const onlyConnectionId = rows.length === 1 ? rows[0]?.id : undefined;
    const links = params.links.map((link) => ({ packageId: link.packageId, externalRoomId: link.externalRoomId, connectionId: link.connectionId ?? onlyConnectionId ?? '' }));
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const added = links.filter((link) => rowsById.has(link.connectionId) && !saved.some((candidate) => isSameLink(candidate, link)));
    const touched = rows.filter((row) => added.some((link) => link.connectionId === row.id));
    const roomKeys = new Set((await Promise.all(touched.map(async (row) => (await (await this.openRow(row)).provider.listRooms()).map((room) => `${row.id}:${room.externalRoomId}`)))).flat());
    const packageIds = new Set(items.map((item) => item.id));
    const details = [
      ...(new Set(links.map((link) => link.packageId)).size !== links.length ? [{ path: 'links', message: 'Cada unidade só pode ligar a um quarto' }] : []),
      ...(new Set(links.map((link) => `${link.connectionId}:${link.externalRoomId}`)).size !== links.length ? [{ path: 'links', message: 'Cada quarto só pode ligar a uma unidade' }] : []),
      ...links.filter((link) => !packageIds.has(link.packageId)).map(() => ({ path: 'links', message: 'Unidade não encontrada' })),
      ...links.filter((link) => !rowsById.has(link.connectionId)).map(() => ({ path: 'links', message: 'Escolha a propriedade da Beds24 de cada unidade' })),
      ...added.filter((link) => !roomKeys.has(`${link.connectionId}:${link.externalRoomId}`)).map(() => ({ path: 'links', message: 'Quarto não encontrado na Beds24' })),
    ];
    if (details.length > 0) throw new ChannelConnectionInvalidError('Confira as ligações entre unidades e quartos', details);
    await this.database.transaction(async (transaction) => {
      await transaction.delete(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId));
      if (links.length > 0) await transaction.insert(channelRoomLinks).values(links.map((link) => ({ tenantId, ...link })));
      await recordAudit({
        executor: transaction, tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_ROOM_LINKS_SAVED,
        targetKind: 'channel_connection', targetId: tenantId, metadata: { provider: CHANNEL_PROVIDER.BEDS24, linkCount: links.length },
      });
    });
    return this.getSummary(tenantId);
  }

  // The button "Criar quartos na Beds24": every active lodging package (the category decides; events and the menu never go to the
  // portals) without a room gets one, in the property the owner chose for it. A free room with the same name is linked instead of
  // creating a twin (so a retry after a half-finished click never duplicates), the rest are created in ONE call per property and linked
  // by the ids Beds24 lists afterwards. Links are only added: the ones already saved stay. Saving a link drops the push signal, so prices and dates follow.
  async createRoomsForUnits(params: CreateChannelRoomsParams): Promise<ChannelRoomCreationOutcome> {
    if (this.creatingRooms.has(params.tenantId)) throw new ChannelConnectionInvalidError('Os quartos já estão sendo criados. Aguarde um instante.');
    this.creatingRooms.add(params.tenantId);
    try {
      return await this.createRoomsLocked(params);
    } finally {
      this.creatingRooms.delete(params.tenantId);
    }
  }

  private async createRoomsLocked(params: CreateChannelRoomsParams): Promise<ChannelRoomCreationOutcome> {
    const { tenantId, units: requested } = params;
    const rows = requested ? await this.requireRows(tenantId) : [await this.resolve(params)];
    const [items, links] = await Promise.all([this.packages.list({ tenantId, category: 'lodging', onlyActive: true }), this.listLinks(tenantId)]);
    const lodging = items.filter((unit) => unit.category === 'lodging');
    if (requested) this.assertRequestedUnits({ requested, rows, lodging });
    const unitsOf = (row: ChannelConnectionRow): PackageView[] => (requested ? lodging.filter((unit) => requested.some((entry) => entry.packageId === unit.id && entry.connectionId === row.id)) : lodging);
    const { results, failures } = await this.onEach<RoomCreationCounts>({
      rows: rows.filter((row) => unitsOf(row).length > 0), run: (row) => this.createRoomsOfProperty({ actor: params, row, units: unitsOf(row), links }),
    });
    const sum = (field: 'createdCount' | 'linkedExistingCount' | 'alreadyLinkedCount'): number => results.reduce((total, result) => total + result[field], 0);
    return {
      createdCount: sum('createdCount'), linkedExistingCount: sum('linkedExistingCount'), alreadyLinkedCount: sum('alreadyLinkedCount'),
      unmatchedPackageIds: results.flatMap((result) => result.unmatchedPackageIds), failures, summary: await this.getSummary(tenantId),
    };
  }

  private assertRequestedUnits(params: { readonly requested: NonNullable<CreateChannelRoomsParams['units']>; readonly rows: readonly ChannelConnectionRow[]; readonly lodging: readonly PackageView[] }): void {
    const connectionIds = new Set(params.rows.map((row) => row.id));
    const unitIds = new Set(params.lodging.map((unit) => unit.id));
    const details = [
      ...(new Set(params.requested.map((entry) => entry.packageId)).size !== params.requested.length ? [{ path: 'units', message: 'Cada unidade só pode ter um quarto' }] : []),
      ...params.requested.filter((entry) => !unitIds.has(entry.packageId)).map(() => ({ path: 'units', message: 'Unidade não encontrada' })),
      ...params.requested.filter((entry) => !connectionIds.has(entry.connectionId)).map(() => ({ path: 'units', message: 'Escolha a propriedade da Beds24 de cada unidade' })),
    ];
    if (details.length > 0) throw new ChannelConnectionInvalidError('Confira as unidades e as propriedades', details);
  }

  private async createRoomsOfProperty(params: { readonly actor: ActorParams; readonly row: ChannelConnectionRow; readonly units: readonly PackageView[]; readonly links: readonly ChannelRoomLinkView[] }): Promise<RoomCreationCounts> {
    const { actor, row } = params;
    const { tenantId } = row;
    const linkedElsewhere = new Set(params.links.filter((link) => link.connectionId !== row.id).map((link) => link.packageId));
    const units = params.units.filter((unit) => !linkedElsewhere.has(unit.id));
    const links = params.links.filter((link) => link.connectionId === row.id);
    const { provider } = await this.openRow(row);
    const roomsBefore = await provider.listRooms();
    const first = planRoomCreation({ units, rooms: roomsBefore, links });
    const toCreate = first.toCreate.map((unit) => ({ name: unit.name, maximumGuests: guestLimitOfPackage(unit) }));
    let newLinks = first.toLink;
    let unmatched: string[] = [];
    if (toCreate.length > 0) {
      const knownIds = new Set(roomsBefore.map((room) => room.externalRoomId));
      await this.createRooms({ ...await this.credentialsOf(row), rooms: toCreate });
      const roomsAfter = await provider.listRooms();
      const second = planRoomCreation({ units, rooms: roomsAfter.filter((room) => !knownIds.has(room.externalRoomId)), links: [...links, ...first.toLink] });
      newLinks = [...first.toLink, ...second.toLink];
      unmatched = second.toCreate.map((unit) => unit.id);
    }
    if (newLinks.length > 0) {
      await this.database.transaction(async (transaction) => {
        await transaction.insert(channelRoomLinks).values(newLinks.map((link) => ({ tenantId, connectionId: row.id, packageId: link.packageId, externalRoomId: link.externalRoomId })));
        await recordAudit({
          executor: transaction, tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.CHANNEL_ROOMS_CREATED,
          targetKind: 'channel_connection', targetId: row.id, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId, createdCount: toCreate.length, linkedCount: newLinks.length },
        });
      });
    }
    return {
      createdCount: toCreate.length - unmatched.length, linkedExistingCount: first.toLink.length, alreadyLinkedCount: first.alreadyLinkedCount + params.units.length - units.length, unmatchedPackageIds: unmatched,
    };
  }

  // The button "Enviar textos dos quartos": the description, amenities, inclusions and notes of every linked lodging unit go to
  // its Beds24 room (what Airbnb receives with the sync type "Everything"), property by property. Only text; photos have no API and stay in the
  // Beds24 panel. Idempotent: sending again writes the same texts, and a unit without a link is skipped.
  async sendRoomContent(params: ChannelTargetParams): Promise<ChannelRoomContentOutcome> {
    const rows = params.connectionId ? [await this.resolve(params)] : await this.requireRows(params.tenantId);
    const [links, units] = await Promise.all([this.listLinks(params.tenantId), this.packages.list({ tenantId: params.tenantId, category: 'lodging', onlyActive: true })]);
    const byId = new Map(units.filter((unit) => unit.category === 'lodging').map((unit) => [unit.id, unit]));
    const { results, failures } = await this.onEach({
      rows, run: (row) => this.sendContentOfProperty({ actor: params, row, links: links.filter((link) => link.connectionId === row.id), units: byId }),
    });
    return { sentCount: results.reduce((total, count) => total + count, 0), skippedCount: byId.size - links.filter((link) => byId.has(link.packageId)).length, failures };
  }

  private async sendContentOfProperty(params: { readonly actor: ActorParams; readonly row: ChannelConnectionRow; readonly links: readonly ChannelRoomLinkView[]; readonly units: ReadonlyMap<string, PackageView> }): Promise<number> {
    const { actor, row } = params;
    const rooms = params.links.flatMap((link) => {
      const unit = params.units.get(link.packageId);
      return unit ? [{ externalRoomId: link.externalRoomId, texts: buildRoomTexts(unit) }] : [];
    });
    if (rooms.length === 0) return 0;
    await (this.contentSender ?? ((sendParams) => updateBeds24RoomContent({ ...sendParams, providerFetch: this.providerFetch })))({ ...await this.credentialsOf(row), rooms });
    await recordAudit({
      executor: this.database, tenantId: row.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.CHANNEL_ROOM_CONTENT_SENT,
      targetKind: 'channel_connection', targetId: row.id, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId, roomCount: rooms.length },
    });
    return rooms.length;
  }

  private createRooms(params: Parameters<ChannelRoomCreator>[0]): Promise<void> {
    return this.roomCreator ? this.roomCreator(params) : createBeds24Rooms({ ...params, providerFetch: this.providerFetch });
  }

  private async credentialsOf(row: ChannelConnectionRow): Promise<{ readonly refreshToken: string; readonly propertyId: number }> {
    return { refreshToken: await this.vault.open({ tenantId: row.tenantId, connectionId: row.id, sealed: row.sealedRefreshToken, field: 'refreshToken' }), propertyId: row.propertyId };
  }

  // The new secret appears only in this answer; the old one of the same property stops working at once (the other properties keep theirs).
  async generateWebhookSecret(params: ChannelTargetParams): Promise<string> {
    const row = await this.resolve(params);
    const webhookSecret = randomBytes(CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES).toString('base64url');
    const sealed = await this.vault.seal({ tenantId: row.tenantId, connectionId: row.id, secret: webhookSecret, field: 'webhookSecret' });
    await this.database.transaction(async (transaction) => {
      const updated = await transaction.update(channelConnections).set({ sealedWebhookSecret: sealed, updatedBy: params.actorId, updatedAt: this.now() }).where(eq(channelConnections.id, row.id)).returning({ id: channelConnections.id });
      if (updated.length === 0) throw new ChannelConnectionNotFoundError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CHANNEL_WEBHOOK_SECRET_GENERATED,
        targetKind: 'channel_connection', targetId: row.id, metadata: { provider: CHANNEL_PROVIDER.BEDS24, propertyId: row.propertyId },
      });
    });
    this.providers.delete(row.id);
    return webhookSecret;
  }

  // The seam for push and pull: one connection of the company and its provider, or undefined when it is gone.
  async open(ref: ChannelConnectionRef): Promise<OpenedChannel | undefined> {
    const [row] = await this.database.select().from(channelConnections).where(and(eq(channelConnections.id, ref.connectionId), eq(channelConnections.tenantId, ref.tenantId)));
    return row ? this.openRow(row) : undefined;
  }

  // The seam for the webhook, which only knows the company. A row whose secrets do not open is left out (and logged) so the other properties keep receiving.
  async openAll(tenantId: string): Promise<OpenedChannel[]> {
    const rows = await this.listRows(tenantId);
    if (rows.length === 0) return [];
    return (await this.onEach({ rows, run: (row) => this.openRow(row) })).results;
  }

  private async openRow(row: ChannelConnectionRow): Promise<OpenedChannel> {
    const stamp = row.updatedAt.getTime();
    const cached = this.providers.get(row.id);
    if (cached && cached.stamp === stamp) return { row, provider: cached.provider };
    const owner = { tenantId: row.tenantId, connectionId: row.id };
    const [refreshToken, webhookSecret] = await Promise.all([
      this.vault.open({ ...owner, sealed: row.sealedRefreshToken, field: 'refreshToken' }),
      this.vault.open({ ...owner, sealed: row.sealedWebhookSecret, field: 'webhookSecret' }),
    ]);
    const provider = this.createProvider({ refreshToken, propertyId: row.propertyId, webhookSecret });
    this.providers.set(row.id, { stamp, provider });
    return { row, provider };
  }

  private async resolveRefreshToken(params: ConnectChannelParams): Promise<string> {
    if (params.refreshToken) return params.refreshToken;
    if (params.inviteCode) return exchangeInviteCode({ inviteCode: params.inviteCode, providerFetch: this.providerFetch });
    if (params.fromConnectionId) return (await this.credentialsOf(await this.resolve({ tenantId: params.tenantId, connectionId: params.fromConnectionId }))).refreshToken;
    throw new ChannelConnectionInvalidError('Informe o convite ou o refresh token da Beds24', [{ path: 'inviteCode', message: 'Informe o convite da Beds24' }]);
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
