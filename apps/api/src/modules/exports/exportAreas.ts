// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeDto } from '@adatechnology/payment-contracts';

import { describeAgeList } from '@/shared/booking/party';
import type { AdvanceOrderView } from '@/modules/catalog/advanceOrders.service';
import type { MessageHistoryItem } from '@/modules/mail/messageHistory.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import type { StaffListItem } from '@/modules/staff/staffUsers.service';
import type { DocumentView } from '@/modules/whatsapp/whatsappDocuments.service';
import { EXPORT_CELL_KIND, type ExportColumn } from '@/shared/http/exportFormats';

import { EXPORT_LABEL, auditActionLabel, labelOf } from './exportLabels';

// Only what the screen of each list shows: no e-mail, notes, links or other fields kept out of the table.
export type CustomerExportRow = { readonly name: string | null; readonly phone: string | null; readonly email: string | null; readonly createdAt: string };
export type AuditExportRow = { readonly createdAt: string; readonly actorName: string | null; readonly action: string };

const TEXT = EXPORT_CELL_KIND.TEXT;
const NARROW_WIDTH = 12;
const MEDIUM_WIDTH = 18;
const WIDE_WIDTH = 32;

export const RESERVATION_COLUMNS: readonly ExportColumn<ReservationView>[] = [
  { header: 'Código', kind: TEXT, width: NARROW_WIDTH, value: (row) => row.code },
  { header: 'Hóspede', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.guestName },
  { header: 'Telefone', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.guestPhoneFormatted },
  { header: 'Empresa', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.company?.tradeName ?? null },
  { header: 'Razão social', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.company?.legalName ?? null },
  { header: 'CNPJ', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.company?.cnpjFormatted ?? null },
  { header: 'CNPJ verificado', kind: TEXT, width: NARROW_WIDTH, value: (row) => (row.company ? (row.company.isCnpjVerified ? 'Sim' : 'Não') : null) },
  { header: 'Tipo', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => labelOf(EXPORT_LABEL.reservationKind, row.kind) },
  { header: 'Solicitação', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => (row.requestType === 'quote' ? 'Pedido de orçamento' : 'Reserva') },
  { header: 'Entrada', kind: EXPORT_CELL_KIND.DATE, width: NARROW_WIDTH, value: (row) => row.checkIn },
  { header: 'Saída', kind: EXPORT_CELL_KIND.DATE, width: NARROW_WIDTH, value: (row) => row.checkOut },
  { header: 'Horário', kind: TEXT, width: NARROW_WIDTH, value: (row) => row.reservedTime },
  { header: 'Pessoas', kind: EXPORT_CELL_KIND.INTEGER, width: NARROW_WIDTH, value: (row) => row.guests },
  { header: 'Adultos', kind: EXPORT_CELL_KIND.INTEGER, width: NARROW_WIDTH, value: (row) => row.adults },
  { header: 'Crianças', kind: EXPORT_CELL_KIND.INTEGER, width: NARROW_WIDTH, value: (row) => row.children },
  { header: 'Idades das crianças', kind: EXPORT_CELL_KIND.TEXT, width: NARROW_WIDTH, value: (row) => describeAgeList(row.childrenAges, row.childrenMonths) },
  { header: 'Berços', kind: EXPORT_CELL_KIND.INTEGER, width: NARROW_WIDTH, value: (row) => row.cribsNeeded },
  // Masked on purpose: an export leaves the panel, so the whole document never goes into it.
  { header: 'Documentos dos acompanhantes', kind: TEXT, width: WIDE_WIDTH, value: (row) => (row.companionDocumentsMasked.length > 0 ? row.companionDocumentsMasked.join(' | ') : null) },
  { header: 'Canal', kind: TEXT, width: NARROW_WIDTH, value: (row) => labelOf(EXPORT_LABEL.reservationChannel, row.channel) },
  { header: 'Origem (fonte)', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.origin?.source ?? null },
  { header: 'Origem (mídia)', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.origin?.medium ?? null },
  { header: 'Origem (campanha)', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.origin?.campaign ?? null },
  { header: 'Status', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => labelOf(EXPORT_LABEL.reservationStatus, row.status) },
];

export const ORDER_COLUMNS: readonly ExportColumn<AdvanceOrderView>[] = [
  { header: 'Código', kind: TEXT, width: NARROW_WIDTH, value: (row) => row.code },
  { header: 'Cliente', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.customerName },
  { header: 'Telefone', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.contactPhoneFormatted },
  { header: 'Para quando', kind: EXPORT_CELL_KIND.DATE, width: NARROW_WIDTH, value: (row) => row.scheduledFor },
  { header: 'Horário', kind: TEXT, width: NARROW_WIDTH, value: (row) => row.scheduledTime },
  { header: 'Pessoas', kind: EXPORT_CELL_KIND.INTEGER, width: NARROW_WIDTH, value: (row) => row.people },
  { header: 'Total (R$)', kind: EXPORT_CELL_KIND.MONEY, width: NARROW_WIDTH, value: (row) => row.totalCents },
  { header: 'Canal', kind: TEXT, width: NARROW_WIDTH, value: (row) => labelOf(EXPORT_LABEL.orderChannel, row.channel) },
  { header: 'Status', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => labelOf(EXPORT_LABEL.orderStatus, row.status) },
];

export const CUSTOMER_COLUMNS: readonly ExportColumn<CustomerExportRow>[] = [
  { header: 'Nome', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.name ?? 'Sem nome' },
  { header: 'Telefone', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.phone },
  { header: 'E-mail', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.email },
  { header: 'Cadastro', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.createdAt },
];

export const AUDIT_COLUMNS: readonly ExportColumn<AuditExportRow>[] = [
  { header: 'Quando', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.createdAt },
  { header: 'Quem', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.actorName ?? 'Sistema' },
  { header: 'O quê', kind: TEXT, width: WIDE_WIDTH, value: (row) => auditActionLabel(row.action) },
];

export const DOCUMENT_COLUMNS: readonly ExportColumn<DocumentView>[] = [
  { header: 'Arquivo', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.filename },
  { header: 'Tipo', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.mimeType },
  { header: 'Tamanho (bytes)', kind: EXPORT_CELL_KIND.INTEGER, width: MEDIUM_WIDTH, value: (row) => row.sizeBytes },
  { header: 'Enviado por', kind: TEXT, width: NARROW_WIDTH, value: (row) => labelOf(EXPORT_LABEL.documentSource, row.source) },
  { header: 'Contato', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.contactName },
  { header: 'Recebido em', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.linkedAt },
];

export const STAFF_COLUMNS: readonly ExportColumn<StaffListItem>[] = [
  { header: 'Nome', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.name },
  { header: 'E-mail', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.email },
  { header: 'Perfil', kind: TEXT, width: NARROW_WIDTH, value: (row) => labelOf(EXPORT_LABEL.role, row.role) },
  { header: 'Situação', kind: TEXT, width: NARROW_WIDTH, value: (row) => (row.isLocked ? 'Bloqueado' : labelOf(EXPORT_LABEL.staffStatus, row.status)) },
  { header: 'Último acesso', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.lastLoginAt },
];

export const MESSAGE_COLUMNS: readonly ExportColumn<MessageHistoryItem>[] = [
  { header: 'Quando', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.createdAt },
  { header: 'Canal', kind: TEXT, width: NARROW_WIDTH, value: (row) => (row.channel === 'email' ? 'E-mail' : 'WhatsApp') },
  { header: 'Destinatário', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.targetMasked },
  { header: 'Mensagem', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.templateLabel },
  { header: 'Modelo', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.templateKey },
  { header: 'Status', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => row.statusLabel },
  { header: 'Motivo', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.reason },
  { header: 'Reenvio', kind: TEXT, width: NARROW_WIDTH, value: (row) => (row.isResend ? 'Sim' : 'Não') },
];

const CHARGE_PURPOSE_LABEL: Readonly<Record<string, string>> = { deposit: 'Sinal', full: 'Valor total', balance: 'Saldo', security_deposit: 'Caução' };
const CHARGE_METHOD_LABEL: Readonly<Record<string, string>> = { pix: 'Pix', payment_link: 'Cartão (link)', boleto: 'Boleto', debit: 'Débito (balcão)', cash: 'Dinheiro', transfer: 'Transferência' };
const CHARGE_STATUS_LABEL: Readonly<Record<string, string>> = { pending: 'Pendente', authorized: 'Pré-autorizada', approved: 'Paga', refunded: 'Estornada', chargeback: 'Contestada', failed: 'Falhou' };

// The payer's name only (the e-mail stays out): the same columns the charges table shows.
export const CHARGE_COLUMNS: readonly ExportColumn<ChargeDto>[] = [
  { header: 'Criada em', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => (row as ChargeDto & { readonly createdAt?: string }).createdAt ?? null },
  { header: 'Finalidade', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => CHARGE_PURPOSE_LABEL[row.purpose] ?? row.purpose },
  { header: 'Forma', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => CHARGE_METHOD_LABEL[row.manualMethod ?? row.kind] ?? row.kind },
  { header: 'Pagador', kind: TEXT, width: WIDE_WIDTH, value: (row) => row.payer.name },
  { header: 'Valor (R$)', kind: EXPORT_CELL_KIND.MONEY, width: NARROW_WIDTH, value: (row) => row.amountCents },
  { header: 'Estornado (R$)', kind: EXPORT_CELL_KIND.MONEY, width: NARROW_WIDTH, value: (row) => row.refundedCents },
  { header: 'Situação', kind: TEXT, width: MEDIUM_WIDTH, value: (row) => CHARGE_STATUS_LABEL[row.status] ?? row.status },
  { header: 'Vencimento', kind: EXPORT_CELL_KIND.DATETIME, width: MEDIUM_WIDTH, value: (row) => row.dueAt },
];
