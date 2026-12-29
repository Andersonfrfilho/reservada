// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';
import { and, asc, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { evolutionLines } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { EvolutionLineNotConnectedError, EvolutionNotConfiguredError, EvolutionUnavailableError } from './evolutionLine.errors';
import type { EvolutionGateway, EvolutionInstance, EvolutionLineState } from './evolutionGateway';

export type EvolutionLineView = {
  readonly id: string;
  readonly label: string;
  readonly purpose: string;
  readonly state: EvolutionLineState | 'unknown';
  readonly numberLastDigits: string | null;
  readonly connectedAt: string | null;
  readonly needsReconnect: boolean;
  readonly createdAt: string;
};

export type EvolutionQrView = { readonly state: EvolutionLineState; readonly qrBase64: string | null; readonly pairingCode: string | null };

type Actor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
type LineRow = typeof evolutionLines.$inferSelect;

const TOKEN_AAD_PREFIX = 'evolution-line-token:';
const VISIBLE_DIGITS = 4;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const logger = createLogger('evolution-lines');
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Dependencies = {
  readonly database: Database;
  readonly gateway: EvolutionGateway | undefined;
  readonly vaultKey: { readonly keyId: string; readonly keyBase64: string };
  // Prefix of every instance name, so staging and production lines never mix on a shared server.
  readonly instancePrefix: string;
};

async function guarded<TResult>(work: () => Promise<TResult>): Promise<TResult> {
  try {
    return await work();
  } catch (error: unknown) {
    logger.warn('evolution call failed', { error: describeError(error) });
    throw new EvolutionUnavailableError();
  }
}

// Post-sale WhatsApp lines (T5.1): the team creates a line, reads its QR code with the company's phone and sees whether it is connected.
export class EvolutionLinesService {
  private readonly envelope;

  constructor(private readonly dependencies: Dependencies) {
    const { keyId, keyBase64 } = dependencies.vaultKey;
    this.envelope = createSecretEnvelopeProvider({ activeKeyId: keyId, keys: { [keyId]: new Uint8Array(Buffer.from(keyBase64, 'base64')) } });
  }

  get isConfigured(): boolean {
    return this.dependencies.gateway !== undefined;
  }

  async list(tenantId: string): Promise<EvolutionLineView[]> {
    const rows = await this.dependencies.database.select().from(evolutionLines).where(eq(evolutionLines.tenantId, tenantId)).orderBy(asc(evolutionLines.createdAt));
    const states = await Promise.allSettled(rows.map(async (row) => this.refreshState(row)));
    return rows.map((row, index) => {
      const settled = states[index];
      const fresh = settled?.status === 'fulfilled' ? settled.value : { row, state: 'unknown' as const };
      return this.viewOf(fresh.row, fresh.state);
    });
  }

  async create(params: { readonly actor: Actor; readonly label: string }): Promise<EvolutionLineView> {
    const gateway = this.gatewayOrFail();
    const { actor } = params;
    const instanceName = `${this.dependencies.instancePrefix}-${actor.tenantId.slice(0, 8)}-${randomBytes(4).toString('hex')}`;
    const token = await guarded(() => gateway.createInstance(instanceName));
    const [row] = await this.dependencies.database.insert(evolutionLines).values({
      tenantId: actor.tenantId, label: params.label, instanceName, sealedToken: await this.seal({ tenantId: actor.tenantId, instanceName, token }), createdBy: actor.actorId,
    }).returning();
    if (!row) throw new EvolutionUnavailableError();
    await recordAudit({ executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EVOLUTION_LINE_CREATED, targetKind: 'evolution_line', targetId: row.id, metadata: { origin: 'panel' } });
    return this.viewOf(row, 'close');
  }

  async qrCode(params: { readonly tenantId: string; readonly lineId: string }): Promise<EvolutionQrView> {
    const gateway = this.gatewayOrFail();
    const row = await this.rowOf(params);
    const instance = await this.instanceOf(row);
    const { state } = await guarded(() => this.refreshState(row));
    if (state === 'open') return { state, qrBase64: null, pairingCode: null };
    const qr = await guarded(() => gateway.qrCodeOf(instance));
    return { state, ...qr };
  }

  async disconnect(params: { readonly actor: Actor; readonly lineId: string }): Promise<EvolutionLineView> {
    const gateway = this.gatewayOrFail();
    const { actor } = params;
    const row = await this.rowOf({ tenantId: actor.tenantId, lineId: params.lineId });
    const instance = await this.instanceOf(row);
    await guarded(() => gateway.logout(instance));
    const [updated] = await this.dependencies.database.update(evolutionLines).set({ connectedAt: null, numberLastDigits: null, updatedAt: new Date() }).where(eq(evolutionLines.id, row.id)).returning();
    await recordAudit({ executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EVOLUTION_LINE_DISCONNECTED, targetKind: 'evolution_line', targetId: row.id, metadata: { origin: 'panel' } });
    return this.viewOf(updated ?? row, 'close');
  }

  // A post-sale message through the company's first connected line, one at a time per line with a pause between them (the chip must not look like a broadcast).
  async sendFromLine(params: { readonly tenantId: string; readonly to: string; readonly text: string; readonly gapMs: number }): Promise<{ readonly lineId: string } | undefined> {
    const gateway = this.gatewayOrFail();
    const rows = await this.dependencies.database.select().from(evolutionLines).where(eq(evolutionLines.tenantId, params.tenantId)).orderBy(asc(evolutionLines.createdAt));
    for (const row of rows) {
      const instance = await this.instanceOf(row);
      if ((await gateway.stateOf(instance).catch(() => 'close')) !== 'open') continue;
      // One sender per line at a time (any process): the lock holds while the pause and the send run.
      await this.dependencies.database.transaction(async (transaction) => {
        await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${row.id}))`);
        const [current] = await transaction.select({ lastSentAt: evolutionLines.lastSentAt }).from(evolutionLines).where(eq(evolutionLines.id, row.id));
        const wait = (current?.lastSentAt?.getTime() ?? 0) + params.gapMs - Date.now();
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(wait, params.gapMs)));
        await gateway.sendText({ instance, to: params.to, text: params.text });
        await transaction.update(evolutionLines).set({ lastSentAt: new Date() }).where(eq(evolutionLines.id, row.id));
      });
      return { lineId: row.id };
    }
    return undefined;
  }

  // The line's WhatsApp name and photo, straight on the phone's account (no review), only while it is connected.
  async updateProfile(params: { readonly actor: Actor; readonly lineId: string; readonly name?: string | undefined; readonly photo?: { readonly bytes: Uint8Array } | undefined }): Promise<EvolutionLineView> {
    const gateway = this.gatewayOrFail();
    const { actor } = params;
    const row = await this.rowOf({ tenantId: actor.tenantId, lineId: params.lineId });
    const instance = await this.instanceOf(row);
    const { state } = await guarded(() => this.refreshState(row));
    if (state !== 'open') throw new EvolutionLineNotConnectedError();
    if (params.name) await guarded(() => gateway.updateProfileName({ instance, name: params.name ?? '' }));
    if (params.photo) await guarded(() => gateway.updateProfilePicture({ instance, base64: Buffer.from(params.photo?.bytes ?? []).toString('base64') }));
    await recordAudit({ executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EVOLUTION_LINE_PROFILE_CHANGED, targetKind: 'evolution_line', targetId: row.id, metadata: { fields: [params.name ? 'name' : undefined, params.photo ? 'photo' : undefined].filter(Boolean) } });
    return this.viewOf(row, state);
  }

  // Asks the server how the line is; the first time it shows connected, keeps the number's last digits and when it connected.
  private async refreshState(row: LineRow): Promise<{ readonly row: LineRow; readonly state: EvolutionLineState }> {
    const gateway = this.gatewayOrFail();
    const instance = await this.instanceOf(row);
    const state = await gateway.stateOf(instance);
    if (state !== 'open' || row.connectedAt) return { row, state };
    const number = await gateway.ownerNumberOf(instance).catch(() => null);
    const [updated] = await this.dependencies.database.update(evolutionLines)
      .set({ connectedAt: new Date(), numberLastDigits: number ? number.slice(-VISIBLE_DIGITS) : null, updatedAt: new Date() }).where(eq(evolutionLines.id, row.id)).returning();
    return { row: updated ?? row, state };
  }

  private viewOf(row: LineRow, state: EvolutionLineState | 'unknown'): EvolutionLineView {
    return {
      id: row.id, label: row.label, purpose: row.purpose, state, numberLastDigits: state === 'open' ? row.numberLastDigits : null,
      needsReconnect: row.connectedAt !== null && (state === 'close' || state === 'connecting'),
      connectedAt: state === 'open' ? row.connectedAt?.toISOString() ?? null : null, createdAt: row.createdAt.toISOString(),
    };
  }

  private gatewayOrFail(): EvolutionGateway {
    if (!this.dependencies.gateway) throw new EvolutionNotConfiguredError();
    return this.dependencies.gateway;
  }

  private async rowOf(params: { readonly tenantId: string; readonly lineId: string }): Promise<LineRow> {
    if (!UUID_PATTERN.test(params.lineId)) throw new NotFoundError('Linha');
    const [row] = await this.dependencies.database.select().from(evolutionLines).where(and(eq(evolutionLines.tenantId, params.tenantId), eq(evolutionLines.id, params.lineId)));
    if (!row) throw new NotFoundError('Linha');
    return row;
  }

  private async seal(params: { readonly tenantId: string; readonly instanceName: string; readonly token: string }): Promise<string> {
    const envelope = await this.envelope.encrypt({ plaintext: encoder.encode(params.token), additionalAuthenticatedData: encoder.encode(`${TOKEN_AAD_PREFIX}${params.tenantId}:${params.instanceName}`) });
    return JSON.stringify(envelope);
  }

  private async instanceOf(row: LineRow): Promise<EvolutionInstance> {
    const plaintext = await this.envelope.decrypt({ envelope: JSON.parse(row.sealedToken) as SecretEnvelopeV1, additionalAuthenticatedData: encoder.encode(`${TOKEN_AAD_PREFIX}${row.tenantId}:${row.instanceName}`) });
    return { instanceName: row.instanceName, token: decoder.decode(plaintext) };
  }
}
