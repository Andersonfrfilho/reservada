// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { downloadInvoiceFile, issueInvoiceWithDocument, listReservationInvoices, reissueInvoice, type InvoiceStatus, type StaffInvoice } from '@/api/invoicesApi';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatClock, formatDateTime } from '@/lib/format';
import { Chip, type ChipTone } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Icon, type IconName } from '@/ui/Icon';
import { CancelInvoiceDialog } from './CancelInvoiceDialog';
import { ManualInvoiceDialog } from './ManualInvoiceDialog';
import { canCancelInvoice, describeRetry, summarizeInvoices } from './invoiceSummary';
import { describeInvoiceItem } from './manualInvoiceDraft';
import { maskTakerDocument } from './takerDocumentMask';
import { useToast } from '@/ui/Toast';

const STATUS_VIEW: Readonly<Record<InvoiceStatus, { readonly label: string; readonly tone: ChipTone; readonly icon: IconName }>> = {
  pending: { label: 'Emitindo', tone: 'teal', icon: 'clock' },
  authorized: { label: 'Autorizada', tone: 'green', icon: 'check' },
  rejected: { label: 'Recusada', tone: 'red', icon: 'close' },
  needs_taker_document: { label: 'Falta o CPF ou CNPJ', tone: 'amber', icon: 'alert' },
  failed: { label: 'Não emitida', tone: 'red', icon: 'alert' },
  cancelled: { label: 'Cancelada', tone: 'gray', icon: 'close' },
};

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
        {invoice.isManual ? <Chip tone="teal">Manual</Chip> : null}
        {invoice.environment === 'homologacao' ? <Chip tone="gray">Homologação</Chip> : null}
        {invoice.environment === 'producao' ? <Chip tone="green">Produção</Chip> : null}
        <span className="muted">{formatDateTime(invoice.authorizedAt ?? invoice.createdAt)}</span>
      </p>
      {invoice.isManual && invoice.items.length > 0 ? (
        <ul className="invoice-items muted">{invoice.items.map((item, index) => <li key={`${index}-${item.description}`}>{describeInvoiceItem(item)}</li>)}</ul>
      ) : invoice.description ? <p className="muted">{invoice.description}</p> : null}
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
  const [isIssuingManual, setIsIssuingManual] = useState(false);
  const { can } = useAuth();
  const id = useId();
  const summary = invoices.data ? summarizeInvoices(invoices.data) : undefined;
  const alertKey = summary?.alert;

  const topView = summary?.top === undefined ? undefined : STATUS_VIEW[summary.top];
  const alertText = alertKey === 'needs-document' ? 'Falta o CPF ou CNPJ para emitir a nota' : alertKey === 'failed' ? 'A nota não foi emitida; abra para ver o motivo' : '';
  let pill: ReactNode = <span className="invoices-pill skeleton" aria-hidden="true" />;
  if (summary !== undefined) {
    pill = summary.pill === 'none' || topView === undefined
      ? <span className="invoices-pill"><Chip tone="gray">Nenhuma nota ainda</Chip></span>
      : <span className="invoices-pill"><Chip tone={topView.tone}><Icon name={topView.icon} />{summary.pill === 'count' ? `${summary.count} notas` : topView.label}</Chip></span>;
  }

  return (
    <section className={`detail-section reservation-invoices${isOpen ? ' is-open' : ''}`} aria-labelledby={`invoices-${reservationId}`}>
      <h3 id={`invoices-${reservationId}`} className="invoices-heading">
        <button type="button" className="invoices-trigger" id={`${id}-trigger`} aria-expanded={isOpen} aria-controls={`${id}-panel`} onClick={() => setIsOpen((open) => !open)}>
          <span className="invoices-text">
            <span className="invoices-title">Notas fiscais</span>
            <span className={`invoices-alert${summary === undefined ? ' skeleton' : ''}`} role={alertKey === undefined ? undefined : 'status'}>{alertText}</span>
          </span>
          {pill}
          <Icon name="chevron-down" />
        </button>
      </h3>
      <div className="invoices-panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-trigger`} hidden={!isOpen}>
        {can('company:manage') ? <div className="action-row"><button type="button" className="btn btn-secondary" onClick={() => setIsIssuingManual(true)}><Icon name="plus" />Emitir nota manual</button></div> : null}
        <ul className="plain-list">{(invoices.data ?? []).map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onChanged={invoices.reload} />)}</ul>
      </div>
      {isIssuingManual ? <ManualInvoiceDialog reservationId={reservationId} onClose={() => setIsIssuingManual(false)} onIssued={invoices.reload} /> : null}
    </section>
  );
}
