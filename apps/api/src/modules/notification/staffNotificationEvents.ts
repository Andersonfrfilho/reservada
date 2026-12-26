// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import type { ReservationRescheduleService, RescheduledEvent } from '@/modules/reservations/reservationReschedule.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';

import { HANDOFF_DEDUPE_WINDOW_MS, PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from './staffNotification.constant';
import type { NotifyStaff } from './staffNotifier';

const CHANNEL_LABEL = { whatsapp: 'pelo WhatsApp', site: 'pelo site', panel: 'pelo painel', ota: 'pelo portal' } as const;

function formatDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

function describeStay(view: ReservationView): string {
  const period = view.checkOut && view.checkOut !== view.checkIn ? `${formatDay(view.checkIn)} a ${formatDay(view.checkOut)}` : formatDay(view.checkIn);
  const place = view.packageName ? `${view.packageName} · ` : '';
  const people = `${view.guests} ${view.guests === 1 ? 'pessoa' : 'pessoas'}`;
  const addon = view.addons.length > 0 ? ` · Opcionais: ${view.addons.map((item) => item.label).join(', ')}` : '';
  return `${view.guestName} · ${place}${period} · ${people}${addon}`;
}

export function buildReservationNotice(view: ReservationView): Parameters<NotifyStaff>[0] | undefined {
  if (view.channel === 'panel') return undefined;
  const isQuote = view.requestType === 'quote';
  return {
    tenantId: '', category: isQuote ? STAFF_NOTIFICATION_CATEGORY.QUOTE : STAFF_NOTIFICATION_CATEGORY.RESERVATION,
    title: isQuote ? `Novo pedido de orçamento ${CHANNEL_LABEL[view.channel]}` : `Nova reserva ${CHANNEL_LABEL[view.channel]}`,
    message: describeStay(view), link: PANEL_LINK.RESERVATION(view.code), dedupeKey: `reservation:created:${view.id}`,
  };
}

function describePeriod(row: { readonly checkIn: string; readonly checkOut: string | null; readonly reservedTime: string | null }): string {
  if (row.reservedTime) return `${formatDay(row.checkIn)} às ${row.reservedTime}`;
  return row.checkOut && row.checkOut !== row.checkIn ? `${formatDay(row.checkIn)} a ${formatDay(row.checkOut)}` : formatDay(row.checkIn);
}

export function buildRescheduleNotice(event: RescheduledEvent): Omit<Parameters<NotifyStaff>[0], 'tenantId'> {
  const { before, after } = event;
  return {
    category: STAFF_NOTIFICATION_CATEGORY.RESERVATION, title: `Hóspede trocou a data · ${after.code}`,
    message: `${after.guestName} · ${describePeriod(before)} → ${describePeriod(after)}`, link: PANEL_LINK.RESERVATION(after.code),
    dedupeKey: `reservation:rescheduled:${after.id}:${after.guestRescheduleCount}`,
  };
}

const CHANNEL_NOUN = { email: 'e-mail', whatsapp: 'mensagem de WhatsApp' } as const;

// The retries ran out: the team sees it in the bell and resends from Notificações → Envios.
export function buildDeliveryExhaustedNotice(event: { readonly tenantId: string; readonly deliveryId: string; readonly channel: string }): Parameters<NotifyStaff>[0] {
  const noun = event.channel in CHANNEL_NOUN ? CHANNEL_NOUN[event.channel as keyof typeof CHANNEL_NOUN] : 'mensagem';
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.DELIVERY, title: `Não foi possível enviar um ${noun}`,
    message: 'As tentativas automáticas acabaram. Abra Envios para ver o motivo e reenviar.', link: PANEL_LINK.DELIVERY_HISTORY, dedupeKey: `delivery:exhausted:${event.deliveryId}`,
  };
}

// A reservation timer (expiry, balance charge, reminder...) ran out of attempts: ids only, the team opens the reservations to see what is stuck.
export function buildJobExhaustedNotice(event: { readonly tenantId: string; readonly jobId: string }): Parameters<NotifyStaff>[0] {
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION_JOB, title: 'Uma tarefa automática de reserva falhou',
    message: 'As tentativas automáticas acabaram. Abra as reservas para conferir e tratar à mão.', link: PANEL_LINK.RESERVATIONS, dedupeKey: `reservation-job:exhausted:${event.jobId}`,
  };
}

// The portals link broke for good (credentials, mapping): ids only, once a day per property until a person fixes it.
export function buildChannelErrorNotice(event: { readonly tenantId: string; readonly connectionId: string; readonly propertyId: number | undefined; readonly day: string }): Parameters<NotifyStaff>[0] {
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION_JOB, title: 'A ligação com os portais precisa de atenção',
    message: `A Beds24 recusou o envio ou a leitura${event.propertyId ? ` da propriedade ${event.propertyId}` : ''}. Abra Empresa > Portais de reserva para ver o motivo e corrigir; enquanto isso a agenda dos portais pode ficar desatualizada.`,
    link: PANEL_LINK.CHANNELS, dedupeKey: `channel:error:${event.connectionId}:${event.day}`,
  };
}

export const CHANNEL_BOOKING_NOTICE_KIND = { CONFLICT: 'conflict', UNLINKED_ROOM: 'unlinked_room', NEW: 'new' } as const;
export type ChannelBookingNoticeKind = (typeof CHANNEL_BOOKING_NOTICE_KIND)[keyof typeof CHANNEL_BOOKING_NOTICE_KIND];

// A portal booking: `conflict` carries both codes (the pending copy of the portal booking and the reservation holding the dates), `unlinked_room` has no unit to put it on.
export function buildChannelBookingNotice(event: {
  readonly tenantId: string; readonly kind: ChannelBookingNoticeKind; readonly dedupeId: string; readonly portal: string; readonly period: string;
  readonly portalCode?: string | undefined; readonly otherCodes?: readonly string[] | undefined; readonly packageName?: string | undefined;
}): Parameters<NotifyStaff>[0] {
  const base = { tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION };
  if (event.kind === CHANNEL_BOOKING_NOTICE_KIND.CONFLICT) {
    return {
      ...base, title: `Conflito de datas · ${event.portalCode ?? event.portal}`,
      message: `${event.portal} trouxe ${event.period}${event.packageName ? ` em ${event.packageName}` : ''}, mas as datas já estão com ${(event.otherCodes ?? []).join(', ')}. Resolva uma das duas reservas.`,
      link: PANEL_LINK.RESERVATION(event.portalCode ?? ''), dedupeKey: `channel:conflict:${event.dedupeId}`,
    };
  }
  if (event.kind === CHANNEL_BOOKING_NOTICE_KIND.UNLINKED_ROOM) {
    return {
      ...base, title: `Reserva de ${event.portal} em quarto sem unidade`, message: `Chegou ${event.period} num quarto da Beds24 que não está ligado a nenhuma unidade. Ligue em Empresa > Portais de reserva e bloqueie as datas na agenda.`,
      link: PANEL_LINK.CHANNELS, dedupeKey: `channel:unlinked:${event.dedupeId}`,
    };
  }
  return { ...base, title: `Nova reserva de ${event.portal}`, message: `${event.period}${event.packageName ? ` · ${event.packageName}` : ''}`, link: PANEL_LINK.RESERVATION(event.portalCode ?? ''), dedupeKey: `channel:new:${event.dedupeId}` };
}

export const PAYMENT_NOTICE_KIND = { CONFIRMED: 'confirmed', CONFIRMING: 'confirming', REOPENED_CONFIRMING: 'reopened_confirming', REFUNDED_CONFIRMING: 'refunded_confirming', REOPENED: 'reopened', DATES_TAKEN: 'dates_taken', NOT_WAITING: 'not_waiting', CLEARED_ON_CLOSED: 'cleared_on_closed', DUPLICATE_PAYMENT: 'duplicate_payment', REFUNDED: 'refunded', UNCONFIRMED: 'unconfirmed', UNCONFIRMED_CHANGE: 'unconfirmed_change', BALANCE_PAID: 'balance_paid', BALANCE_OVERDUE: 'balance_overdue', SECURITY_DEPOSIT_PAID: 'security_deposit_paid', SECURITY_DEPOSIT_TERM_ACCEPTED: 'security_deposit_term_accepted' } as const;
export type PaymentNoticeKind = (typeof PAYMENT_NOTICE_KIND)[keyof typeof PAYMENT_NOTICE_KIND];

const PAYMENT_NOTICE_TEXT: Readonly<Record<PaymentNoticeKind, { readonly title: string; readonly message: string }>> = {
  confirmed: { title: 'Pagamento recebido', message: 'O pagamento caiu e a reserva está confirmada.' },
  confirming: { title: 'Pagamento aprovado, aguardando compensação', message: 'O pagamento foi aprovado, mas o dinheiro ainda não compensou. As datas seguem reservadas e a reserva fica em confirmação até a compensação.' },
  reopened_confirming: { title: 'Pagamento tardio aprovado: reserva em confirmação', message: 'O pagamento foi aprovado depois do prazo e as datas seguiam livres: a reserva voltou como em confirmação, até o dinheiro compensar.' },
  refunded_confirming: { title: 'Pagamento em confirmação foi estornado ou contestado', message: 'A reserva segue em confirmação com as datas reservadas, mas o dinheiro não vai compensar. Abra a reserva e cancele, ou combine um novo pagamento com o hóspede.' },
  reopened: { title: 'Pagamento tardio: reserva reaberta', message: 'O pagamento chegou depois do prazo e as datas seguiam livres: a reserva voltou a confirmada.' },
  dates_taken: { title: 'Pagamento tardio: datas ocupadas', message: 'O pagamento chegou depois do prazo e as datas já foram ocupadas. Estorne o valor ou combine outra data com o hóspede.' },
  not_waiting: { title: 'Pagamento de reserva que não aguarda pagamento', message: 'O pagamento foi aprovado, mas a reserva está cancelada, recusada ou ainda é só um pedido, e nada mudou nela. Avalie o estorno do valor.' },
  cleared_on_closed: { title: 'Dinheiro compensado numa reserva encerrada', message: 'O dinheiro compensou, mas a reserva está cancelada, recusada ou ainda é só um pedido, e nada mudou nela. Avalie o estorno do valor.' },
  unconfirmed: { title: 'Aviso de pagamento não confirmado na Stripe', message: 'Chegou um aviso de pagamento que a Stripe não confirma, e a reserva não foi confirmada. Se o pagamento existe, o sistema tenta de novo; se não, confira a Stripe antes de agir.' },
  unconfirmed_change: { title: 'Aviso de estorno ou falha não confirmado na Stripe', message: 'Chegou um aviso de estorno, contestação ou falha que a Stripe não confirma, e a cobrança foi mantida como estava. Se o aviso é verdadeiro, o sistema tenta de novo; se não, confira a Stripe antes de agir.' },
  duplicate_payment: { title: 'Pagamento em duplicidade', message: 'A reserva recebeu mais de um pagamento aprovado do sinal ou do valor total. Abra a reserva e estorne o pagamento a mais.' },
  balance_paid: { title: 'Saldo recebido', message: 'O hóspede pagou o saldo da reserva.' },
  security_deposit_paid: { title: 'Caução recebida', message: 'O hóspede pagou a caução da reserva. Ela é devolvida depois da saída pelo estorno, com aprovação de outra pessoa.' },
  security_deposit_term_accepted: { title: 'Termo de caução aceito', message: 'O hóspede aceitou o termo de caução e a cobrança da caução foi pedida.' },
  balance_overdue: { title: 'Saldo vencido', message: 'O saldo da reserva venceu sem pagamento. A reserva continua confirmada: fale com o hóspede ou combine o pagamento no balcão.' },
  refunded: { title: 'Estorno ou contestação de pagamento', message: 'O provedor registrou a devolução ou a contestação de um pagamento. Abra a reserva para conferir.' },
};

// A payment that reached the reservation (by the provider's notice): the code only, never the guest or the amount. One notice per charge and outcome.
export function buildPaymentNotice(event: { readonly tenantId: string; readonly kind: PaymentNoticeKind; readonly reservationCode: string; readonly dedupeId: string }): Parameters<NotifyStaff>[0] {
  const text = PAYMENT_NOTICE_TEXT[event.kind];
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION, title: `${text.title} · ${event.reservationCode}`, message: text.message,
    link: PANEL_LINK.RESERVATION(event.reservationCode), dedupeKey: `payment:${event.kind}:${event.dedupeId}`,
  };
}

// The NFS-e of a paid charge needs a person: the national system refused it, it could not be confirmed after every try, or the guest's document is missing. No document or name in the text.
export const INVOICE_NOTICE_KIND = { REJECTED: 'rejected', FAILED: 'failed', NEEDS_TAKER_DOCUMENT: 'needs_taker_document', CHARGE_REVERSED: 'charge_reversed', RESERVATION_CANCELLED: 'reservation_cancelled' } as const;
export type InvoiceNoticeKind = (typeof INVOICE_NOTICE_KIND)[keyof typeof INVOICE_NOTICE_KIND];
const INVOICE_NOTICE_TEXT: Readonly<Record<InvoiceNoticeKind, { readonly title: string; readonly message: string }>> = {
  rejected: { title: 'Nota fiscal recusada', message: 'O Sistema Nacional recusou a nota. Abra a reserva, veja o motivo em Pagamentos, corrija e emita de novo.' },
  failed: { title: 'Nota fiscal não emitida', message: 'As tentativas automáticas acabaram sem confirmar a nota. Abra a reserva, confira em Pagamentos e emita de novo.' },
  needs_taker_document: { title: 'Nota fiscal precisa do CPF ou CNPJ', message: 'Não temos o documento de quem pagou. Abra a reserva, informe o CPF ou CNPJ em Pagamentos e a nota sai.' },
  charge_reversed: { title: 'Nota autorizada de cobrança estornada', message: 'A cobrança desta nota foi estornada ou contestada. Abra a reserva e, se for o caso, cancele a nota em Pagamentos (não é cancelada sozinha).' },
  reservation_cancelled: { title: 'Reserva cancelada com nota fiscal emitida', message: 'Esta reserva tem nota autorizada. Confira com o contador se a nota deve ser cancelada e, se for o caso, cancele em Pagamentos (não é cancelada sozinha).' },
};

export function buildInvoiceNotice(event: { readonly tenantId: string; readonly kind: InvoiceNoticeKind; readonly reservationCode: string; readonly dedupeId: string }): Parameters<NotifyStaff>[0] {
  const text = INVOICE_NOTICE_TEXT[event.kind];
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.DELIVERY, title: `${text.title} · ${event.reservationCode}`, message: text.message,
    link: PANEL_LINK.RESERVATION(event.reservationCode), dedupeKey: `invoice:${event.kind}:${event.dedupeId}`,
  };
}

// A payment notice that no automatic try could settle: ids only, once per notice (the team confirms the payment at Stripe and reprocesses it by hand).
export function buildPaymentWebhookGivenUpNotice(event: { readonly tenantId: string; readonly eventId: string }): Parameters<NotifyStaff>[0] {
  return {
    tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION_JOB, title: 'Um aviso de pagamento não pôde ser processado',
    message: 'As tentativas automáticas acabaram. Confira o pagamento na Stripe e reprocesse o aviso; se foi pago, confirme a reserva.', link: PANEL_LINK.RESERVATIONS, dedupeKey: `payment-webhook:given-up:${event.eventId}`,
  };
}

export function buildHandoffDedupeKey(params: { readonly conversationId: string; readonly occurredAt: Date }): string {
  return `handoff:${params.conversationId}:${Math.floor(params.occurredAt.getTime() / HANDOFF_DEDUPE_WINDOW_MS)}`;
}

type RegisterParams = {
  readonly notifyStaff: NotifyStaff;
  readonly reservationsService: ReservationsService;
  readonly advanceOrdersService: AdvanceOrdersService;
  readonly rescheduleService: ReservationRescheduleService;
};

// New reservations, quotes and advance orders reach the team's inbox as soon as they are saved, whichever channel created them.
export function registerStaffNotifications(params: RegisterParams): void {
  params.reservationsService.onCreated = async (tenantId, view) => {
    const notice = buildReservationNotice(view);
    if (notice) await params.notifyStaff({ ...notice, tenantId });
  };
  params.rescheduleService.onRescheduled = async (event) => {
    await params.notifyStaff({ ...buildRescheduleNotice(event), tenantId: event.tenantId });
  };
  params.advanceOrdersService.onCreated = async ({ tenantId, orderId }) => {
    const [order] = (await params.advanceOrdersService.list({ tenantId, orderId })).items;
    if (!order) return;
    await params.notifyStaff({
      tenantId, category: STAFF_NOTIFICATION_CATEGORY.ORDER, title: `Novo pedido antecipado ${CHANNEL_LABEL[order.channel]}`,
      message: `${order.customerName} · ${formatDay(order.scheduledFor)} às ${order.scheduledTime} · ${order.people} ${order.people === 1 ? 'pessoa' : 'pessoas'}`,
      link: PANEL_LINK.ORDER(order.code), dedupeKey: `order:created:${order.id}`,
    });
  };
}
