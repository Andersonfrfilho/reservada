// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { cancelInvoice, downloadInvoiceFile, issueInvoiceWithDocument, listReservationInvoices, reissueInvoice, type InvoiceStatus, type StaffInvoice } from '@/api/invoicesApi';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatClock, formatDateTime } from '@/lib/format';
import { Chip, type ChipTone } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Icon, type IconName } from '@/ui/Icon';
import { CANCEL_REASON_MAXIMUM_LENGTH, CANCEL_REASON_MINIMUM_LENGTH, canCancelInvoice, canConfirmCancel, describeRetry, isCancelReasonValid, summarizeInvoices } from './invoiceSummary';
import { maskTakerDocument } from './takerDocumentMask';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

const STATUS_VIEW: Readonly<Record<InvoiceStatus, { readonly label: string; readonly tone: ChipTone; readonly icon: IconName }>> = {
  pending: { label: 'Emitindo', tone: 'teal', icon: 'clock' },
  authorized: { label: 'Autorizada', tone: 'green', icon: 'check' },
  rejected: { label: 'Recusada', tone: 'red', icon: 'close' },
  needs_taker_document: { label: 'Falta o CPF ou CNPJ', tone: 'amber', icon: 'alert' },
  failed: { label: 'Não emitida', tone: 'red', icon: 'alert' },
  cancelled: { label: 'Cancelada', tone: 'gray', icon: 'close' },
};

// Two steps so a note is never cancelled by one stray click: the reason first, then a plain confirmation that repeats what will happen.
function CancelInvoiceDialog({ invoice, onClose, onCancelled }: { readonly invoice: StaffInvoice; readonly onClose: () => void; readonly onCancelled: () => void }): ReactNode {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const isValid = isCancelReasonValid(reason);
  const remaining = CANCEL_REASON_MINIMUM_LENGTH - reason.trim().length;
  const keepRef = useRef<HTMLButtonElement>(null);
  const shownAtRef = useRef(0);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  // The confirmation opens on the safe button: Enter from "Continuar" can never run on into the cancellation.
  useEffect(() => {
    if (!isConfirming) return;
    shownAtRef.current = Date.now();
    keepRef.current?.focus();
  }, [isConfirming]);
  // The dialog's own focus lands on "Fechar"; the reason step starts where the typing is.
  useEffect(() => {
    if (!isConfirming) reasonRef.current?.focus();
  }, [isConfirming]);

  function handleConfirmKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.repeat) event.preventDefault();
  }

  function handleConfirmClick(): void {
    if (!canConfirmCancel({ shownAt: shownAtRef.current, now: Date.now(), isRepeat: false })) return;
    void handleCancel();
  }

  async function handleCancel(): Promise<void> {
    setIsBusy(true);
    setError(undefined);
    try {
      await cancelInvoice({ invoiceId: invoice.id, reason: reason.trim() });
      toast.success('Nota cancelada.');
      onCancelled();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
      setIsConfirming(false);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Modal title="Cancelar nota fiscal" onClose={onClose}>
      {isConfirming ? (
        <div key="confirm" className="invoice-cancel-confirm">
          <p className="confirm-message">A nota {invoice.number ?? ''} de {formatCents(invoice.amountCents)} será cancelada no Sistema Nacional. Isso não pode ser desfeito.</p>
          <p className="muted invoice-cancel-reason">Motivo: {reason.trim()}</p>
          <div className="form-actions">
            <button ref={keepRef} type="button" className="btn btn-secondary" disabled={isBusy} onClick={() => setIsConfirming(false)}>Voltar e manter a nota</button>
            <button type="button" className="btn btn-danger" aria-busy={isBusy} disabled={isBusy} onKeyDown={handleConfirmKeyDown} onClick={handleConfirmClick}>{isBusy ? 'Cancelando…' : 'Cancelar a nota'}</button>
          </div>
        </div>
      ) : (
        <div key="reason" className="invoice-cancel-reason-step">
          {error ? <p className="field-error" role="alert">{error}</p> : null}
          <Field label="Motivo do cancelamento" hint={isValid || reason === '' ? `Mínimo de ${CANCEL_REASON_MINIMUM_LENGTH} caracteres. Fica no histórico da nota.` : `Faltam ${remaining} caracteres.`}>
            {(props) => <textarea {...props} ref={reasonRef} rows={3} maxLength={CANCEL_REASON_MAXIMUM_LENGTH} value={reason} onChange={(event) => setReason(event.target.value)} />}
          </Field>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Voltar</button>
            <button type="button" className="btn btn-danger" disabled={!isValid} onClick={() => setIsConfirming(true)}>Continuar</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InvoiceRow({ invoice, onChanged }: { readonly invoice: StaffInvoice; readonly onChanged: () => void }): ReactNode {
  const toast = useToast();
  const [document, setDocument] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isConfirmingReal, setIsConfirmingReal] = useState(false);
  const { can } = useAuth();
  const retryNote = describeRetry(invoice, formatClock);
  const view = STATUS_VIEW[invoice.status];
  const asksRealConfirmation = invoice.isReplacement && invoice.environment === 'homologacao' && can('company:manage');

  async function run(action: () => Promise<unknown>, success: string): Promise<void> {
    setIsBusy(true);
    try {
      await action();
      toast.success(success);
      setDocument('');
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <li className="invoice-row">
      <p className="payment-state">
        <strong>{invoice.number ? `Nota ${invoice.number}` : 'Nota fiscal'} · {formatCents(invoice.amountCents)}</strong>
        <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>
        {invoice.environment === 'homologacao' ? <Chip tone="gray">Homologação</Chip> : null}
        <span className="muted">{formatDateTime(invoice.authorizedAt ?? invoice.createdAt)}</span>
      </p>
      {invoice.statusDescription && invoice.status !== 'authorized' ? <p className="muted" role="status">{invoice.statusDescription}</p> : null}
      {retryNote ? <p className="muted" role="status">{retryNote}</p> : null}
      <div className="action-row">
        {invoice.hasPdf ? <button type="button" className="btn btn-secondary" onClick={() => void run(() => downloadInvoiceFile({ invoiceId: invoice.id, kind: 'pdf', number: invoice.number }), 'PDF baixado.')}><Icon name="file" />PDF</button> : null}
        {invoice.hasXml ? <button type="button" className="btn btn-secondary" onClick={() => void run(() => downloadInvoiceFile({ invoiceId: invoice.id, kind: 'xml', number: invoice.number }), 'XML baixado.')}><Icon name="file" />XML</button> : null}
        {invoice.canReissue && invoice.status !== 'needs_taker_document' ? (
          <button type="button" className="btn btn-secondary" aria-busy={isBusy} disabled={isBusy} onClick={() => (asksRealConfirmation ? setIsConfirmingReal(true) : void run(() => reissueInvoice({ invoiceId: invoice.id }), invoice.isReplacement ? 'Nova nota pedida.' : 'Emissão pedida de novo.'))}><Icon name="check" />{invoice.isReplacement ? 'Emitir nova nota' : 'Emitir de novo'}</button>
        ) : null}
        {isConfirmingReal ? (
          <p className="muted" role="alert">
            Esta nota nova pode ser <strong>real, com valor fiscal</strong>, se a empresa estiver em produção. Só o dono confirma.{' '}
            <button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy} onClick={() => void run(() => reissueInvoice({ invoiceId: invoice.id, confirmProduction: true }), 'Nova nota pedida.')}>Confirmar nota real</button>{' '}
            <button type="button" className="btn btn-secondary" disabled={isBusy} onClick={() => setIsConfirmingReal(false)}>Voltar</button>
          </p>
        ) : null}
        {canCancelInvoice({ status: invoice.status, isOwner: can('company:manage') }) ? (
          <button type="button" className="btn btn-secondary" onClick={() => setIsCancelling(true)}><Icon name="close" />Cancelar nota</button>
        ) : null}
      </div>
      {isCancelling ? <CancelInvoiceDialog invoice={invoice} onClose={() => setIsCancelling(false)} onCancelled={onChanged} /> : null}
      {invoice.status === 'needs_taker_document' ? (
        <>
          <Field label="CPF ou CNPJ de quem pagou" hint="Vai só para a emissão desta nota; não fica guardado.">
            {(props) => <input {...props} type="text" inputMode="numeric" maxLength={18} value={document} onChange={(event) => setDocument(maskTakerDocument(event.target.value))} />}
          </Field>
          <button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy || document.replace(/\D/gu, '').length < 11} onClick={() => void run(() => issueInvoiceWithDocument({ invoiceId: invoice.id, document }), 'Nota enviada para emissão.')}><Icon name="check" />Emitir a nota</button>
        </>
      ) : null}
    </li>
  );
}

// The notes of one reservation. The block always exists with a fixed-height header (title, one line of alert, summary chip), so loading and any
// number of notes move nothing; the list lives in a collapsed panel the user opens. The panel only opens by click on its header.
export function ReservationInvoices({ reservationId }: { readonly reservationId: string }): ReactNode {
  const invoices = useResource(() => listReservationInvoices(reservationId), [reservationId]);
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const summary = invoices.data ? summarizeInvoices(invoices.data) : undefined;
  const alertKey = summary?.alert;

  const topView = summary?.top === undefined ? undefined : STATUS_VIEW[summary.top];
  const alertText = alertKey === 'needs-document' ? 'Falta o CPF ou CNPJ para emitir a nota' : alertKey === 'failed' ? 'A nota não foi emitida; abra para ver o motivo' : '';
  const hasNotes = summary !== undefined && summary.count > 0;
  let pill: ReactNode = <span className="invoices-pill skeleton" aria-hidden="true" />;
  if (summary !== undefined) {
    pill = summary.pill === 'none' || topView === undefined
      ? <span className="invoices-pill"><Chip tone="gray">Nenhuma nota ainda</Chip></span>
      : <span className="invoices-pill"><Chip tone={topView.tone}><Icon name={topView.icon} />{summary.pill === 'count' ? `${summary.count} notas` : topView.label}</Chip></span>;
  }

  return (
    <section className={`detail-section reservation-invoices${isOpen ? ' is-open' : ''}`} aria-labelledby={`invoices-${reservationId}`}>
      <h3 id={`invoices-${reservationId}`} className="invoices-heading">
        <button type="button" className="invoices-trigger" id={`${id}-trigger`} aria-expanded={isOpen} aria-controls={`${id}-panel`} disabled={!hasNotes} onClick={() => setIsOpen((open) => !open)}>
          <span className="invoices-text">
            <span className="invoices-title">Notas fiscais</span>
            <span className={`invoices-alert${summary === undefined ? ' skeleton' : ''}`} role={alertKey === undefined ? undefined : 'status'}>{alertText}</span>
          </span>
          {pill}
          <Icon name="chevron-down" />
        </button>
      </h3>
      <div className="invoices-panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-trigger`} hidden={!isOpen}>
        <ul className="plain-list">{(invoices.data ?? []).map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onChanged={invoices.reload} />)}</ul>
      </div>
    </section>
  );
}
