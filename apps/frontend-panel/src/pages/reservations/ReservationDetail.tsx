// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describePartyDraft, partyFromReservation } from '@/lib/party';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { changeReservationStatus, getReservation, placeReservationHold } from '@/api/reservationsApi';
import type { ReservationHold, ReservationKind, ReservationStatus } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime, formatIsoDate } from '@/lib/format';
import { describeHistoryChanges, describeHistoryOrigin } from '@/lib/historyChanges';
import { auditActionLabel, CHANNEL_LABEL, KIND_LABEL, KIND_TONE } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { ReservationJourney } from '@/ui/ReservationJourney';
import { ReservationStatusChip } from '@/ui/ReservationStatusChip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Modal } from '@/ui/Modal';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { Field } from '@/ui/Field';
import { useToast } from '@/ui/Toast';

import { CompanyBlock } from './CompanyBlock';
import { MoneyInput } from '@/pages/catalog/packageRules/MoneyInput';
import { SuggestionsBlock } from '@/pages/suggestions/SuggestionsBlock';
import { WelcomeBlock } from './WelcomeBlock';
import { CompanionsDialog } from './CompanionsDialog';
import { CompanionsSection } from './CompanionsSection';
import { loadPaymentFacts } from './loadPaymentFacts';
import { ReservationInvoices } from './ReservationInvoices';
import { ReservationPayments } from './ReservationPayments';
import { StayRecordsBlock } from './StayRecordsBlock';
import { ReplyPanel } from './ReplyPanel';

type ReservationDetailProps = { reservationId: string; onClose: () => void; onEdit: () => void; onChanged: () => void; refreshToken: number };

const DATE_LABEL: Record<ReservationKind, { start: string }> = { lodging: { start: 'Entrada' }, event: { start: 'Data do evento' }, restaurant: { start: 'Dia' } };
const PAYMENT_METHOD_LABEL = { pix: 'Pix', card: 'Cartão', boleto: 'Boleto' } as const;

// "De R$ 2.000,00 por R$ 1.600,00 (oferta X) · " when the quote lowered the price; nothing for a hold that had no discount.
function describeHoldDiscounts(hold: ReservationHold): string {
  if (hold.listPriceCents === null || hold.listPriceCents === hold.totalCents) return '';
  const reasons = [hold.offer === null ? '' : `oferta ${hold.offer.name}`, hold.couponDiscountCents === null || hold.couponDiscountCents <= 0 ? '' : 'cupom'].filter((reason) => reason !== '');
  return `De ${formatCents(hold.listPriceCents)} por ${formatCents(hold.totalCents)}${reasons.length > 0 ? ` (${reasons.join(' + ')})` : ''} · `;
}
const ACTIONS: { status: ReservationStatus; label: string; from: ReservationStatus[]; isDestructive: boolean }[] = [
  { status: 'confirmed', label: 'Confirmar', from: ['pending', 'awaiting_payment', 'payment_confirming', 'refused', 'cancelled'], isDestructive: false },
  { status: 'refused', label: 'Recusar', from: ['pending'], isDestructive: true },
  { status: 'cancelled', label: 'Cancelar', from: ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'], isDestructive: true },
  { status: 'pending', label: 'Voltar para reserva', from: ['confirmed', 'refused', 'cancelled'], isDestructive: false },
];

export function ReservationDetail({ reservationId, onClose, onEdit, onChanged, refreshToken }: ReservationDetailProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(() => getReservation(reservationId), [reservationId, refreshToken]);
  const payment = useResource(() => loadPaymentFacts(reservationId, resource.data), [reservationId, refreshToken, resource.data?.status, resource.data?.hold === null]);
  const [note, setNote] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isEditingCompanions, setIsEditingCompanions] = useState(false);
  const [holdTotalCents, setHoldTotalCents] = useState(0);
  const reservation = resource.data;
  const isQuoteRequest = reservation?.requestType === 'quote';
  const needsHoldPrice = Boolean(reservation?.canPlaceHold) && (isQuoteRequest || reservation?.estimatedPriceCents === null);

  async function handleStatus(status: ReservationStatus, label: string, isDestructive: boolean): Promise<void> {
    if (isDestructive) {
      const isConfirmed = await confirm({ title: `${label} esta reserva?`, message: 'O hóspede não é avisado automaticamente; use “Responder pelo WhatsApp” para contar a ele.', confirmLabel: label });
      if (!isConfirmed) return;
    }
    setIsBusy(true);
    try {
      await changeReservationStatus(reservationId, { status, ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success('Status atualizado.');
      setNote('');
      resource.reload();
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleHold(): Promise<void> {
    const quoteWarning = isQuoteRequest ? ' O valor negociado vale no lugar do cálculo do pacote: a capacidade, o dia de entrada e o mínimo de noites deste pedido não são conferidos. Datas fechadas e folgas da empresa continuam valendo.' : '';
    const isConfirmed = await confirm({ title: 'Gerar reserva aguardando pagamento?', message: `As datas ficam bloqueadas para outros pedidos até o prazo de pagamento da empresa. Passado o prazo sem pagamento, voltam a ficar livres.${quoteWarning}`, confirmLabel: 'Gerar reserva', isDestructive: false });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      await placeReservationHold(reservationId, holdTotalCents > 0 ? { totalCents: holdTotalCents } : {});
      toast.success('Reserva gerada.');
      setHoldTotalCents(0);
      resource.reload();
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Modal title={reservation ? `Reserva ${reservation.code}` : 'Reserva'} onClose={onClose} isWide>
      {resource.error && !reservation ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {!reservation && !resource.error ? <LoadingState /> : null}
      {reservation ? (
        <>
          <div className="row"><ReservationStatusChip status={reservation.status} /><Chip tone="peach">{CHANNEL_LABEL[reservation.channel]}</Chip><Chip tone={KIND_TONE[reservation.kind]}>{KIND_LABEL[reservation.kind]}</Chip>{reservation.addons.map((addon) => <Chip key={addon.productId} tone="green">{addon.label}</Chip>)}{reservation.requestType === 'quote' ? <Chip tone="amber">Pedido de orçamento</Chip> : null}{reservation.hasSurprise ? <Chip tone="green">Surpresa</Chip> : null}{reservation.cribsNeeded > 0 ? <Chip tone="teal">{reservation.cribsNeeded === 1 ? 'Berço' : `${reservation.cribsNeeded} berços`}</Chip> : null}</div>
          <ReservationJourney status={reservation.status} isPrepaid={reservation.hold !== null} paymentMethod={reservation.hold?.paymentMethod} paymentIssue={payment.data?.paymentIssue} isPaymentMissing={payment.data?.isPaymentMissing} />
          <dl className="detail-grid detail-section">
            <div><dt>Hóspede</dt><dd>{reservation.guestName}</dd></div>
            <div><dt>Telefone</dt><dd>{reservation.guestPhoneFormatted}</dd></div>
            <div><dt>E-mail</dt><dd>{reservation.guestEmail ?? '—'}</dd></div>
            <div className="is-wide"><dt>Conta do site</dt><dd>{reservation.guestAccount ? (
              <span className="guest-account-chips">
                <Chip tone={reservation.guestAccount.isEmailVerified ? 'green' : 'amber'}>{reservation.guestAccount.isEmailVerified ? 'E-mail confirmado' : 'E-mail pendente'}</Chip>
                <Chip tone={reservation.guestAccount.isPhoneVerified ? 'green' : 'amber'}>{reservation.guestAccount.isPhoneVerified ? 'Celular confirmado' : 'Celular pendente'}</Chip>
              </span>) : 'Sem conta no site'}</dd></div>
            {reservation.kind === 'restaurant' ? null : <div><dt>Pacote</dt><dd>{reservation.packageName ?? 'Sem pacote definido'}</dd></div>}
            {reservation.priceOptionLabel ? <div><dt>Opção</dt><dd>{reservation.priceOptionLabel}</dd></div> : null}
            {reservation.hold !== null ? <div><dt>Valor da reserva</dt><dd>{formatCents(reservation.hold.totalCents)}</dd></div> : null}
            {reservation.hold === null && reservation.estimatedPriceCents !== null ? <div><dt>Estimativa</dt><dd>{formatCents(reservation.estimatedPriceCents)} <small className="muted">a equipe confirma o valor</small></dd></div> : null}
            {reservation.couponCode !== null ? <div><dt>Cupom</dt><dd><code className="template-key">{reservation.couponCode}</code> <Chip tone="green">{reservation.couponDiscountPercent}% de desconto</Chip>{reservation.discountedPriceCents !== null ? <> · com desconto {formatCents(reservation.discountedPriceCents)}</> : null} <small className="muted">a equipe confirma o valor</small></dd></div> : null}
            {reservation.hold === null ? null : <div className="is-wide"><dt>Reserva aguardando pagamento</dt><dd>{describeHoldDiscounts(reservation.hold)}{reservation.hold.balanceCents <= 0 ? <>Valor total {formatCents(reservation.hold.totalCents)}</> : <>Sinal {formatCents(reservation.hold.depositCents)} de {formatCents(reservation.hold.totalCents)}</>} · {PAYMENT_METHOD_LABEL[reservation.hold.paymentMethod]}{reservation.status === 'awaiting_payment' && reservation.hold.expiresAt !== null ? <> · datas reservadas até {formatDateTime(reservation.hold.expiresAt)}</> : null}</dd></div>}
            {reservation.hold === null || reservation.hold.balanceCents <= 0 ? null : <div className="is-wide"><dt>Saldo restante</dt><dd>{formatCents(reservation.hold.balanceCents)}{reservation.hold.balanceDueOn === null ? null : <> · vence em {formatIsoDate(reservation.hold.balanceDueOn)}</>} · a cobrança é gerada sozinha antes do vencimento, enviada ao hóspede e aparece aqui em Pagamentos</dd></div>}
            <div><dt>{DATE_LABEL[reservation.kind].start}</dt><dd>{formatIsoDate(reservation.checkIn)}</dd></div>
            {reservation.kind === 'restaurant' ? <div><dt>Horário</dt><dd>{reservation.reservedTime ?? '—'}</dd></div> : <div><dt>{reservation.kind === 'lodging' ? 'Saída' : 'Fim'}</dt><dd>{formatIsoDate(reservation.checkOut)}</dd></div>}
            <div><dt>Pessoas</dt><dd>{reservation.children > 0 ? `${reservation.guests} pessoas · ` : ''}{describePartyDraft(partyFromReservation(reservation))}</dd></div>
            {reservation.origin !== null ? <div><dt>Origem</dt><dd><Chip tone="teal">{reservation.origin.label}</Chip></dd></div> : null}
            <div><dt>Criada em</dt><dd>{formatDateTime(reservation.createdAt)}</dd></div>
            <div className="is-wide"><dt>Observações</dt><dd>{reservation.notes || '—'}</dd></div>
            {reservation.statusNote ? <div className="is-wide"><dt>Nota do status</dt><dd>{reservation.statusNote}</dd></div> : null}
          </dl>
          {reservation.hasSurprise || reservation.welcome.bookerGender !== null || reservation.welcome.bookerBirthDate !== null || reservation.companions.some((companion) => companion.gender !== null || companion.birthDate !== null) ? <WelcomeBlock reservation={reservation} welcome={reservation.welcome} companions={reservation.companions} /> : null}
          {reservation.addons.length > 0 ? (
            <section className="detail-section">
              <h3>Opcionais pedidos</h3>
              <ul className="detail-list">{reservation.addons.map((addon) => <li key={addon.productId}><strong>{addon.label}</strong> <small className="muted">{addon.priceCents === null ? 'Valor sob consulta' : formatCents(addon.priceCents)}: confirme o valor com o hóspede</small></li>)}</ul>
            </section>
          ) : null}
          {reservation.company ? <CompanyBlock company={reservation.company} /> : null}
          {reservation.guests > 1 || reservation.companions.length > 0 ? <CompanionsSection companions={reservation.companions} guests={reservation.guests} partyLabel={describePartyDraft(partyFromReservation(reservation))} isCompany={reservation.billingKind === 'company'} onEdit={() => setIsEditingCompanions(true)} /> : null}
          <section className="detail-section">
            <h3>Ações</h3>
            <div className="field"><label htmlFor="status-note">Observação para o histórico (opcional)</label><input id="status-note" value={note} onChange={(event) => setNote(event.target.value)} /></div>
            {needsHoldPrice ? (
              <Field label="Valor total da reserva" hint={isQuoteRequest ? 'Pedido de orçamento: informe o valor negociado com o hóspede. A cobrança e o prazo seguem as regras da empresa; não entra oferta nem cupom.' : 'Pacote sob consulta: informe o valor combinado. A cobrança e o prazo seguem as regras da empresa.'}>
                {(props) => <MoneyInput id={props.id} cents={holdTotalCents} describedBy={props['aria-describedby']} onChange={setHoldTotalCents} />}
              </Field>
            ) : null}
            <div className="action-row">
              {reservation.canPlaceHold ? <button type="button" className="btn btn-primary" disabled={isBusy || (needsHoldPrice && holdTotalCents <= 0)} onClick={() => void handleHold()}>Gerar reserva aguardando pagamento</button> : null}
              {ACTIONS.filter((action) => action.from.includes(reservation.status)).map((action) => (
                <button key={action.status} type="button" className={action.isDestructive ? 'btn btn-secondary' : 'btn btn-primary'} disabled={isBusy} onClick={() => void handleStatus(action.status, action.label, action.isDestructive)}>{action.label}</button>
              ))}
              {reservation.kind === 'restaurant' ? null : <button type="button" className="btn btn-secondary" onClick={onEdit}>Editar</button>}
              {reservation.conversationId ? <Link className="btn btn-secondary" to={`/conversas/${reservation.conversationId}`}>Ver conversa</Link> : null}
            </div>
          </section>
          <SuggestionsBlock reservationId={reservation.id} chosenAddonIds={reservation.addons.map((addon) => addon.productId)} onChanged={() => { resource.reload(); onChanged(); }} />
          {reservation.status === 'confirmed' && reservation.kind !== 'restaurant' ? <StayRecordsBlock reservationId={reservation.id} onChanged={() => { resource.reload(); onChanged(); }} /> : null}
          <ReservationInvoices reservationId={reservation.id} />
          {reservation.hold === null ? null : <ReservationPayments reservationId={reservation.id} reservationCode={reservation.code} onChanged={() => { resource.reload(); onChanged(); }} />}
          <section className="detail-section"><h3>Responder o hóspede</h3><ReplyPanel reservationId={reservation.id} onSent={resource.reload} /></section>
          <section className="detail-section">
            <h3>Histórico</h3>
            {reservation.history.length === 0 ? <p className="muted">Sem registros ainda.</p> : (
              <ul className="history">
                {reservation.history.map((entry) => {
                  const lines = describeHistoryChanges({ metadata: entry.metadata, kind: reservation.kind });
                  const note = typeof entry.metadata?.note === 'string' && entry.metadata.note ? ` · “${entry.metadata.note}”` : '';
                  return (
                    <li key={entry.id}>
                      <strong>{auditActionLabel(entry.action)}</strong>
                      {lines.length > 0 ? <ul className="history-changes">{lines.map((line) => <li key={line}>{line}</li>)}</ul> : null}
                      <small>{describeHistoryOrigin({ metadata: entry.metadata, actorName: entry.actorName })} · {formatDateTime(entry.createdAt)}{note}</small>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {isEditingCompanions ? (
            <CompanionsDialog reservation={reservation} isCompany={reservation.billingKind === 'company'} companions={reservation.companions} onClose={() => setIsEditingCompanions(false)}
              onSaved={() => { setIsEditingCompanions(false); resource.reload(); onChanged(); }} />
          ) : null}
        </>
      ) : null}
    </Modal>
  );
}
