// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeModule, StoredCharge } from '@adatechnology/payment-module';
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, securityDepositAcceptances } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { buildChargeReference } from '@/modules/payments/reservationCharge.service';
import { RESERVATION_STATUS_LABEL, type ReservationRow, type ReservationStatus } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { NotFoundError } from '@/shared/errors/AppError';

import type { DisputeEvidence } from './disputeEvidence.types';
import { renderDisputeEvidenceDocument } from './disputeEvidenceDocument';

export const DISPUTE_EVIDENCE_PATH = '/v1/dispute-evidence';
const LINK_LIFETIME_MS = 5 * 60_000;
const SIGNING_CONTEXT = 'dispute-evidence-url';
const STAY_ACTIONS: ReadonlySet<string> = new Set([AUDIT_ACTION.RESERVATION_CHECKED_IN, AUDIT_ACTION.RESERVATION_CHECKED_OUT]);
const METHOD_LABEL: Readonly<Record<string, string>> = { pix: 'Pix', payment_link: 'Cartão (link de pagamento)', boleto: 'Boleto', debit: 'Débito no balcão', cash: 'Dinheiro no balcão', transfer: 'Transferência' };

type Dependencies = {
  readonly database: Database;
  readonly storage: ObjectStorage;
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly findTaxId: (tenantId: string) => Promise<string | undefined>;
  readonly charges: Pick<ChargeModule['useCases'], 'listByReference'>;
  // Staff id → name, to say who recorded the arrival and departure.
  readonly staffNamesOf: (tenantId: string) => Promise<ReadonlyMap<string, string>>;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

function methodOf(charge: StoredCharge): string {
  return METHOD_LABEL[charge.manualMethod ?? charge.kind] ?? charge.kind;
}

// The dossier the owner sends with a card dispute answer (a PDF to upload to the Stripe dispute): built at the moment it is opened, by a short signed link, from what the system already keeps.
// Opening it is recorded in the reservation history (who, when), because it carries the guest's data out of the panel.
export class DisputeEvidenceService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async linkFor(params: { readonly actor: StaffActor; readonly reservationId: string }): Promise<string> {
    const { actor } = params;
    await this.rowOf({ tenantId: actor.tenantId, reservationId: params.reservationId });
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_DISPUTE_EVIDENCE_OPENED,
      targetKind: 'reservation', targetId: params.reservationId, metadata: { origin: 'panel' },
    });
    const claims = { key: `${actor.tenantId}:${params.reservationId}`, disposition: 'inline' as const, expiresAt: this.now().getTime() + LINK_LIFETIME_MS };
    return `${DISPUTE_EVIDENCE_PATH}/${createMediaToken({ secret: this.dependencies.signingSecret, context: SIGNING_CONTEXT, claims })}`;
  }

  async open(token: string): Promise<string | undefined> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: SIGNING_CONTEXT, token, now: this.now().getTime() });
    const [tenantId, reservationId] = claims?.key.split(':') ?? [];
    if (!tenantId || !reservationId) return undefined;
    return renderDisputeEvidenceDocument(await this.collect({ tenantId, reservationId }));
  }

  async collect(params: { readonly tenantId: string; readonly reservationId: string }): Promise<DisputeEvidence> {
    const row = await this.rowOf(params);
    const [tenant, taxId, charges, account, acceptance, history, staffNames] = await Promise.all([
      this.dependencies.tenantsService.findById(params.tenantId), this.dependencies.findTaxId(params.tenantId),
      this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(row.id) }), this.accountOf(row), this.acceptanceOf(params),
      this.dependencies.database.select({ at: auditEvents.createdAt, action: auditEvents.action, actorId: auditEvents.actorId, metadata: auditEvents.metadata }).from(auditEvents)
        .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, row.id))).orderBy(asc(auditEvents.createdAt)),
      this.dependencies.staffNamesOf(params.tenantId),
    ]);
    return {
      company: { name: tenant.name, taxId: taxId ?? null }, generatedAt: this.now(), timeZone: tenant.timezone,
      reservation: {
        code: row.code, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut, guests: row.guests, statusLabel: RESERVATION_STATUS_LABEL[row.status as ReservationStatus] ?? row.status,
        channel: row.channel, createdAt: row.createdAt, totalCents: row.paymentTotalCents,
      },
      guest: { name: row.guestName, email: row.guestEmail, phone: row.guestPhone, documentLastDigits: account?.cpfLastDigits ?? acceptance?.guestDocumentLastDigits ?? null,
        account: account ? { createdAt: account.createdAt, isEmailVerified: account.emailVerifiedAt !== null, isPhoneVerified: account.phoneVerifiedAt !== null } : null },
      acceptance: acceptance ? {
        acceptedAt: acceptance.acceptedAt, channel: acceptance.channel, ip: acceptance.ip, userAgent: acceptance.userAgent, termVersion: acceptance.termVersion, termSha256: acceptance.termSha256,
        termText: (await this.dependencies.storage.get(acceptance.termObjectKey))?.toString('utf8') ?? '(texto não encontrado no armazenamento)', amountCents: acceptance.amountCents,
        guestName: acceptance.guestName, guestEmail: acceptance.guestEmail, guestPhone: acceptance.guestPhone,
      } : null,
      charges: charges.map((charge) => ({
        purpose: charge.purpose, method: methodOf(charge), amountCents: charge.amountCents, refundedCents: charge.refundedCents, status: charge.status, providerPaymentId: charge.providerPaymentId ?? charge.providerChargeId,
        createdAt: charge.createdAt, updatedAt: charge.updatedAt,
      })),
      history: history.map((entry) => ({ at: entry.at, action: entry.action, origin: typeof entry.metadata['origin'] === 'string' ? entry.metadata['origin'] : null })),
      stayRecords: history.filter((entry) => STAY_ACTIONS.has(entry.action)).map((entry) => ({
        kind: entry.action === AUDIT_ACTION.RESERVATION_CHECKED_IN ? 'check_in' as const : 'check_out' as const, at: entry.at, recordedBy: (entry.actorId ? staffNames.get(entry.actorId) : undefined) ?? 'Equipe',
        isDocumentChecked: entry.metadata['isDocumentChecked'] === true, note: typeof entry.metadata['note'] === 'string' ? entry.metadata['note'] : '',
      })),
    };
  }

  private async rowOf(params: { readonly tenantId: string; readonly reservationId: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  private async accountOf(row: ReservationRow) {
    if (!row.guestAccountId) return undefined;
    const [account] = await this.dependencies.database.select().from(guestAccounts).where(eq(guestAccounts.id, row.guestAccountId));
    return account;
  }

  private async acceptanceOf(params: { readonly tenantId: string; readonly reservationId: string }) {
    const [acceptance] = await this.dependencies.database.select().from(securityDepositAcceptances)
      .where(and(eq(securityDepositAcceptances.tenantId, params.tenantId), eq(securityDepositAcceptances.reservationId, params.reservationId)));
    return acceptance;
  }
}
