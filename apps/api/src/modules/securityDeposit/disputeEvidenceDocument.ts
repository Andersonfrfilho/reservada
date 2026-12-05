// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeHtml } from '@/shared/text/escapeHtml';
import { formatMoney } from '@/shared/text/formatters';

import type { DisputeEvidence } from './disputeEvidence.types';

// The dossier is kept short (10 pages at most): the history keeps the most recent entries that fit.
export const DISPUTE_EVIDENCE_HISTORY_LIMIT = 40;

const PURPOSE_LABEL: Readonly<Record<string, string>> = { deposit: 'Sinal', full: 'Valor total da estadia', balance: 'Saldo', security_deposit: 'Caução' };
const STATUS_LABEL: Readonly<Record<string, string>> = { pending: 'Aguardando pagamento', authorized: 'Autorizado', approved: 'Pago', refunded: 'Estornado', chargeback: 'Contestado', failed: 'Não pago', expired: 'Vencido', cancelled: 'Cancelado' };
const CHANNEL_LABEL: Readonly<Record<string, string>> = { site: 'Site, no formulário de reserva', whatsapp: 'WhatsApp', guest_area: 'Área do hóspede (conta logada)', panel: 'Painel da equipe', ota: 'Portal de reservas' };
const ACTION_LABEL: Readonly<Record<string, string>> = {
  'reservation.created': 'Reserva registrada', 'reservation.updated': 'Reserva editada', 'reservation.status_changed': 'Situação da reserva alterada',
  'reservation.security_deposit_accepted': 'Termo de caução e política de cancelamento aceitos', 'reservation.payment_reversed': 'Pagamento estornado ou contestado',
  'reservation.refund_step': 'Estorno (etapa)', 'reservation.desk_payment': 'Pagamento recebido no balcão', 'reservation.rescheduled_by_guest': 'Data trocada pelo hóspede',
  'reservation.companions_changed': 'Acompanhantes informados', 'reservation.charge_cancelled': 'Cobrança cancelada',
  'reservation.checked_in': 'Entrada do hóspede registrada', 'reservation.checked_out': 'Saída do hóspede registrada', 'reservation.dispute_evidence_opened': 'Dossiê de contestação aberto',
};
const STYLE = `
  @page { size: A4; margin: 16mm; }
  body { font-family: 'Segoe UI', system-ui, sans-serif; color: #1f2933; font-size: 11pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 16pt; margin: 0 0 4px; } h2 { font-size: 12.5pt; margin: 18px 0 6px; border-bottom: 1px solid #cbd2d9; padding-bottom: 3px; }
  .muted { color: #52606d; font-size: 9.5pt; } table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e4e7eb; }
  th { width: 34%; font-weight: 600; } table.list th { width: auto; } pre { white-space: pre-wrap; font-family: inherit; font-size: 10pt; border: 1px solid #cbd2d9; padding: 8px; margin: 6px 0 0; }
  .alert { border: 1px solid #c2410c; padding: 6px 8px; } code { font-size: 9pt; overflow-wrap: anywhere; }`;

function at(params: { readonly date: Date; readonly timeZone: string }): string {
  const text = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23', timeZone: params.timeZone }).format(params.date);
  return `${text} (${params.timeZone})`;
}

// +55 (11) 99999-9999 when the number is Brazilian; anything else as stored.
function phone(raw: string | null): string | null {
  const digits = raw?.replace(/\D/g, '') ?? '';
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match ? `+55 (${match[1]}) ${match[2]}-${match[3]}` : raw;
}

function day(isoDate: string): string {
  const [year, month, dayOfMonth] = isoDate.split('-');
  return `${dayOfMonth}/${month}/${year}`;
}

function rows(entries: readonly (readonly [string, string | null | undefined])[]): string {
  return `<table>${entries.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value ?? '')}</td></tr>`).join('')}</table>`;
}

function reservationSection(evidence: DisputeEvidence): string {
  const { reservation } = evidence;
  return `<h2>1. Reserva</h2>${rows([
    ['Código', reservation.code], ['Hospedagem', reservation.packageName], ['Entrada', day(reservation.checkIn)], ['Saída', reservation.checkOut ? day(reservation.checkOut) : null],
    ['Pessoas', String(reservation.guests)], ['Situação', reservation.statusLabel], ['Feita por', CHANNEL_LABEL[reservation.channel] ?? reservation.channel],
    ['Feita em', at({ date: reservation.createdAt, timeZone: evidence.timeZone })], ['Valor da estadia', reservation.totalCents === null ? null : formatMoney(reservation.totalCents)],
  ])}`;
}

function guestSection(evidence: DisputeEvidence): string {
  const { guest } = evidence;
  return `<h2>2. Identificação do hóspede</h2>${rows([
    ['Nome', guest.name], ['E-mail', guest.email], ['Telefone', phone(guest.phone)], ['CPF (final)', guest.documentLastDigits ? `***.***.**${guest.documentLastDigits.slice(0, 1)}-${guest.documentLastDigits.slice(1)}` : null],
    ['Conta no site criada em', guest.account ? at({ date: guest.account.createdAt, timeZone: evidence.timeZone }) : 'Sem conta no site'],
    ['E-mail confirmado pelo hóspede', guest.account ? (guest.account.isEmailVerified ? 'Sim' : 'Não') : null], ['Telefone comprovado pelo hóspede', guest.account ? (guest.account.isPhoneVerified ? 'Sim' : 'Não') : null],
  ])}`;
}

function acceptanceSection(evidence: DisputeEvidence): string {
  const { acceptance } = evidence;
  if (!acceptance) return '<h2>3. Aceite do termo e da política de cancelamento</h2><p class="alert">O hóspede não aceitou o termo de caução nesta reserva.</p>';
  return `<h2>3. Aceite do termo e da política de cancelamento (antes do pagamento)</h2>${rows([
    ['Aceito em', at({ date: acceptance.acceptedAt, timeZone: evidence.timeZone })], ['Canal', CHANNEL_LABEL[acceptance.channel] ?? acceptance.channel],
    ['Endereço de rede (IP)', acceptance.ip], ['Navegador', acceptance.userAgent], ['Nome informado no aceite', acceptance.guestName], ['E-mail informado no aceite', acceptance.guestEmail],
    ['Telefone informado no aceite', phone(acceptance.guestPhone)], ['Caução aceita', formatMoney(acceptance.amountCents)], ['Versão do termo', acceptance.termVersion],
  ])}<p class="muted">Impressão digital SHA-256 do texto aceito: <code>${escapeHtml(acceptance.termSha256)}</code>. O texto abaixo é o arquivo guardado no momento do aceite, sem alteração.</p><pre>${escapeHtml(acceptance.termText)}</pre>`;
}

function chargesSection(evidence: DisputeEvidence): string {
  if (evidence.charges.length === 0) return '<h2>4. Pagamentos</h2><p>Nenhuma cobrança registrada.</p>';
  const body = evidence.charges.map((charge) => `<tr><td>${escapeHtml(PURPOSE_LABEL[charge.purpose] ?? charge.purpose)}</td><td>${escapeHtml(charge.method)}</td><td>${escapeHtml(formatMoney(charge.amountCents))}${charge.refundedCents > 0 ? ` (devolvido ${escapeHtml(formatMoney(charge.refundedCents))})` : ''}</td><td>${escapeHtml(STATUS_LABEL[charge.status] ?? charge.status)}</td><td>${escapeHtml(at({ date: charge.createdAt, timeZone: evidence.timeZone }))}</td><td><code>${escapeHtml(charge.providerPaymentId ?? '—')}</code></td></tr>`).join('');
  return `<h2>4. Pagamentos</h2><table class="list"><tr><th>Finalidade</th><th>Forma</th><th>Valor</th><th>Situação</th><th>Criada em</th><th>Id no gateway</th></tr>${body}</table>`;
}

function historySection(evidence: DisputeEvidence): string {
  const recent = evidence.history.slice(-DISPUTE_EVIDENCE_HISTORY_LIMIT);
  const body = recent.map((entry) => `<tr><td>${escapeHtml(at({ date: entry.at, timeZone: evidence.timeZone }))}</td><td>${escapeHtml(ACTION_LABEL[entry.action] ?? entry.action)}</td><td>${escapeHtml(entry.origin ?? '')}</td></tr>`).join('');
  return `<h2>5. Histórico da reserva</h2>${recent.length === 0 ? '<p>Sem registros.</p>' : `<table class="list"><tr><th>Quando</th><th>O quê</th><th>Origem</th></tr>${body}</table>`}`;
}

function staySection(evidence: DisputeEvidence): string {
  if (evidence.stayRecords.length === 0) return '<h2>6. Uso da hospedagem</h2><p class="alert">Sem registro de entrada e saída nesta reserva.</p>';
  const body = evidence.stayRecords.map((record) => `<tr><td>${record.kind === 'check_in' ? 'Entrada' : 'Saída'}</td><td>${escapeHtml(at({ date: record.at, timeZone: evidence.timeZone }))}</td><td>${escapeHtml(record.recordedBy)}</td><td>${record.kind === 'check_in' ? (record.isDocumentChecked ? 'Documento oficial com foto conferido' : 'Documento não conferido') : ''}${record.note ? ` · ${escapeHtml(record.note)}` : ''}</td></tr>`).join('');
  return `<h2>6. Uso da hospedagem</h2><table class="list"><tr><th>Registro</th><th>Quando</th><th>Por</th><th>Detalhe</th></tr>${body}</table>`;
}

// Printable A4 dossier the owner saves as PDF and sends with the dispute answer: reservation, who booked, the term accepted before paying (exact text and proof),
// the payments with the provider's ids and the reservation history. Everything escaped; no script.
export function renderDisputeEvidenceDocument(evidence: DisputeEvidence): string {
  const title = `Dossiê de contestação — Reserva ${evidence.reservation.code}`;
  const company = `${evidence.company.name}${evidence.company.taxId ? ` · CNPJ ${evidence.company.taxId}` : ''}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>
<h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(company)} · gerado em ${escapeHtml(at({ date: evidence.generatedAt, timeZone: evidence.timeZone }))}</p>
${reservationSection(evidence)}${guestSection(evidence)}${acceptanceSection(evidence)}${chargesSection(evidence)}${historySection(evidence)}
${staySection(evidence)}
</body></html>`;
}
