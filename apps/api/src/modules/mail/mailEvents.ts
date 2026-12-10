// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { linkReservationToExistingAccount } from '@/modules/guests/existingGuestAccount';
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import type { ReservationRescheduleService } from '@/modules/reservations/reservationReschedule.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { securityAlerts } from '@/modules/security/securityAudit';
import type { RealtimeHub } from '@/infra/http/realtimeHub';
import { REALTIME_EVENT } from '@/infra/http/realtimeHub';
import { isDemoPhoneNumber } from './demoRecipients';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { formatIsoDateBr } from '@/shared/time/dates';
import { describeParty } from '@/shared/booking/partyAges';
import { and, eq, isNotNull } from 'drizzle-orm';
import { cancellationRequests } from '@/infra/database/schema';
import { formatMoney } from '@/shared/text/formatters';

import { MAIL_TEMPLATE_KEY } from './mail.constant';
import { BOOKING_STAFF_ROLES, describeReservationDates, type MailService } from './mail.service';
import { describeStaffHold } from './mailPaymentDetails';
import { mailTextsOf, type MailCancelledStatus } from './mailText';

const logger = createLogger('mail-events');
const PANEL_RESERVATIONS_PATH = '/painel/reservas';
const PANEL_ACTIVITY_PATH = '/painel/atividade';

type RegisterParams = {
  readonly mail: MailService;
  readonly reservationsService: ReservationsService;
  readonly rescheduleService: ReservationRescheduleService;
  readonly advanceOrdersService: AdvanceOrdersService;
  readonly realtimeHub: RealtimeHub;
  readonly database: Database;
  readonly loadReservation: (reservationId: string) => Promise<ReservationRow | undefined>;
  // Beside the confirmation e-mail: the WhatsApp with the link to create the password (queued once per reservation; the queue applies the 24-hour rule).
  readonly onConfirmed?: ((row: ReservationRow) => Promise<unknown>) | undefined;
};

// Every key carries the reservation (and, for dates, the change counter), so a repeated event or a restart never sends the same e-mail twice.
export function registerMailEvents(params: RegisterParams): void {
  const { mail } = params;
  const previousOnCreated = params.reservationsService.onCreated;
  params.reservationsService.onCreated = async (tenantId: string, view: ReservationView) => {
    await previousOnCreated?.(tenantId, view);
    if (isDemoPhoneNumber(view.guestPhone)) return;
    await linkReservationToExistingAccount({ executor: params.database, tenantId, reservationId: view.id }).catch((error: unknown) => logger.warn('account link failed', { error: describeError(error) }));
    // Every channel (site, robot, panel): the guest e-mail only goes when the booking has an address, and its button invites to the guest area.
    await mail.sendGuestReservationMail({ tenantId, reservationId: view.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED, dedupeSuffix: 'created', buttons: 'invite' });
    // The team that typed it in the panel does not need to be told about it; a portal booking already told the team in the panel bell, with the portal and its code.
    if (view.channel === 'panel' || view.channel === 'ota') return;
    await mail.sendStaffMail({
      tenantId, roles: BOOKING_STAFF_ROLES, templateKey: MAIL_TEMPLATE_KEY.STAFF_NEW_PREBOOKING, dedupeKey: `mail:staff-new:${view.id}`, buttonLabel: 'Abrir no painel', panelPath: `${PANEL_RESERVATIONS_PATH}?q=${encodeURIComponent(view.code)}`,
      variables: { reservationCode: view.code, guestName: view.guestName, packageName: view.packageName ?? 'Reserva', guestsCount: String(view.guests), reservationDates: describeReservationDates(view), addons: view.addons.map((addon) => addon.label).join(', '), ...staffGuestDetails(view), ...staffBookingStatus(view) },
    });
  };
  const previousOnOrderCreated = params.advanceOrdersService.onCreated;
  params.advanceOrdersService.onCreated = async (created) => {
    await previousOnOrderCreated?.(created);
    await mail.sendGuestOrderMail(created);
  };
  const previousOnRescheduled = params.rescheduleService.onRescheduled;
  params.rescheduleService.onRescheduled = async (event) => {
    await previousOnRescheduled?.(event);
    const { before, after, tenantId } = event;
    if (isDemoPhoneNumber(after.guestPhone)) return;
    await mail.sendGuestReservationMail({ tenantId, reservationId: after.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_RESCHEDULED, dedupeSuffix: `rescheduled:${after.guestRescheduleCount}`, buttons: 'account' });
    await mail.sendStaffMail({
      tenantId, roles: BOOKING_STAFF_ROLES, templateKey: MAIL_TEMPLATE_KEY.STAFF_GUEST_RESCHEDULED, dedupeKey: `mail:staff-rescheduled:${after.id}:${after.guestRescheduleCount}`, buttonLabel: 'Abrir no painel', panelPath: `${PANEL_RESERVATIONS_PATH}?q=${encodeURIComponent(after.code)}`,
      variables: { reservationCode: after.code, guestName: after.guestName, previousDates: describeReservationDates(before), reservationDates: describeReservationDates(after), packageName: after.packageName ?? 'Reserva', guestsCount: String(after.guests) },
    });
  };
  params.realtimeHub.onPublish = (published) => {
    if (published.event !== REALTIME_EVENT.RESERVATION || !published.payload['id']) return;
    notifyStatus({ ...params, tenantId: published.tenantId, reservationId: published.payload['id'] })
      .catch((error: unknown) => logger.warn('status e-mail failed', { error: describeError(error) }));
  };
  securityAlerts.onLocked = (alert) => {
    const isGuest = alert.actorKind === 'guest';
    const lockedUntil = typeof alert.metadata['lockedUntil'] === 'string' ? new Date(alert.metadata['lockedUntil']) : undefined;
    void mail.sendStaffMail({
      tenantId: alert.tenantId, templateKey: MAIL_TEMPLATE_KEY.STAFF_ACCESS_BLOCKED, dedupeKey: `mail:blocked:${alert.action}:${alert.targetId}:${lockedUntil?.getTime() ?? 'now'}`, buttonLabel: 'Ver atividade no painel', panelPath: PANEL_ACTIVITY_PATH,
      variables: { accessKind: isGuest ? 'hóspede' : 'equipe', maskedIdentifier: typeof alert.metadata['masked'] === 'string' ? alert.metadata['masked'] : alert.targetId, lockedUntilText: lockedUntil ? `${formatIsoDateBr(lockedUntil.toISOString().slice(0, 10))} às ${lockedUntil.toISOString().slice(11, 16)} (UTC)` : 'mais tarde' },
    });
  };
}

async function notifyStatus(params: RegisterParams & { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
  const row = await params.loadReservation(params.reservationId);
  if (!row || row.tenantId !== params.tenantId || row.requestType === 'quote') return;
  if (row.status === 'confirmed') {
    await params.mail.sendGuestReservationMail({ tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, dedupeSuffix: 'confirmed', buttons: 'location' });
    await params.onConfirmed?.(row).catch((error: unknown) => logger.warn('account link WhatsApp not queued', { error: describeError(error) }));
    return;
  }
  if (row.status === 'payment_confirming') {
    await params.mail.sendGuestReservationMail({ tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_PAYMENT_CONFIRMING, dedupeSuffix: 'payment-confirming', buttons: 'account' });
    return;
  }
  if (row.status === 'cancelled' || row.status === 'refused') {
    // A cancellation the team approved after the guest asked: the same e-mail also says how much goes back (recorded before the status changes).
    const [approved] = row.status === 'cancelled'
      ? await params.database.select({ refundCents: cancellationRequests.approvedRefundCents }).from(cancellationRequests).where(and(eq(cancellationRequests.reservationId, row.id), isNotNull(cancellationRequests.approvedRefundCents))).limit(1)
      : [];
    const refundCents = approved?.refundCents ?? 0;
    await params.mail.sendGuestReservationMail({
      tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED, dedupeSuffix: row.status, buttons: 'account',
      extra: (locale) => {
        const texts = mailTextsOf(locale);
        const status = texts.cancelled[row.status as MailCancelledStatus];
        const refundLine = refundCents > 0 ? ` ${texts.cancelledRefund.replace('{amount}', formatMoney(refundCents))}` : '';
        return { statusLabel: status.label, statusTitle: status.title, statusText: `${status.text}${refundLine}` };
      },
    });
  }
}

// A paid booking confirms by itself when the payment clears; only a request without payment (`pending`) waits for the team to confirm or refuse.
export function staffBookingStatus(view: ReservationView): Record<string, string> {
  if (view.status === 'awaiting_payment' && view.hold) {
    return {
      staffHeading: 'Nova reserva aguardando pagamento',
      staffIntro: `${view.guestName} fez uma reserva. As datas ficam seguras até o prazo e ela se confirma sozinha quando o pagamento cair. Não precisa fazer nada agora.`,
      statusLabel: 'Aguardando pagamento',
      estimateText: '',
      ...describeStaffHold({ hold: view.hold }),
    };
  }
  return { staffHeading: 'Nova reserva para conferir', staffIntro: `${view.guestName} pediu uma reserva. Confirme ou recuse no painel.`, statusLabel: 'Aguardando confirmação' };
}

const STAFF_CHANNEL_LABEL = { whatsapp: 'WhatsApp', site: 'Site', panel: 'Painel', ota: 'Portal' } as const;

// What the team needs to call the guest back and check the request at a glance (only in the staff e-mail).
export function staffGuestDetails(view: ReservationView): Record<string, string> {
  const price = view.discountedPriceCents ?? view.estimatedPriceCents;
  return {
    guestPhone: view.guestPhoneFormatted,
    guestEmail: view.guestEmail ?? '',
    partyText: describeParty({ adults: view.adults, children: view.children, childrenAges: view.childrenAges, childrenMonths: view.childrenMonths, cribsNeeded: view.cribsNeeded }),
    channelLabel: STAFF_CHANNEL_LABEL[view.channel],
    estimateText: price === null ? '' : `${formatMoney(price)}${view.priceOptionLabel ? ` · ${view.priceOptionLabel}` : ''}${view.couponCode ? ` · cupom ${view.couponCode}` : ''}`,
    guestNotes: view.notes.trim(),
  };
}
