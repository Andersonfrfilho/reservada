// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestInvoice, GuestReservation } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { summarizeInvoices } from './invoiceSummary';
import { Price } from './Price';

type StayInvoicesProps = { readonly stay: GuestReservation };
type InvoiceStatus = GuestInvoice['status'];

const STATUS_VIEW: Readonly<Record<InvoiceStatus, { readonly labelKey: string; readonly className: string; readonly icon: string }>> = {
  authorized: { labelKey: 'showcase.stays.invoiceStatusAuthorized', className: 'is-authorized', icon: 'check-circle' },
  pending: { labelKey: 'showcase.stays.invoiceStatusPending', className: 'is-waiting', icon: 'clock' },
  rejected: { labelKey: 'showcase.stays.invoiceStatusRejected', className: 'is-rejected', icon: 'x-circle' },
  failed: { labelKey: 'showcase.stays.invoiceStatusFailed', className: 'is-rejected', icon: 'x-circle' },
  needs_taker_document: { labelKey: 'showcase.stays.invoiceStatusNeedsDocument', className: 'is-needs-document', icon: 'user' },
  cancelled: { labelKey: 'showcase.stays.invoiceStatusCancelled', className: 'is-cancelled', icon: 'x' },
};
const STATUS_ORDER: readonly InvoiceStatus[] = ['authorized', 'pending', 'needs_taker_document', 'rejected', 'failed', 'cancelled'];

function sortInvoices(invoices: readonly GuestInvoice[]): readonly GuestInvoice[] {
  return [...invoices].sort((first, second) => STATUS_ORDER.indexOf(first.status) - STATUS_ORDER.indexOf(second.status));
}

function TakerCpfForm({ onSent }: { readonly onSent: () => void }): ReactNode {
  const [cpf, setCpf] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const submit = (): void => {
    setIsBusy(true);
    setError(undefined);
    publicApi.giveFiscalDocument(cpf)
      .then(onSent)
      .catch((failure: unknown) => setError(describeError(failure)))
      .finally(() => setIsBusy(false));
  };
  return (
    <div className="stay-payment">
      <p className="stay-hint"><Icon name="user" />{t('showcase.stays.invoiceNeedsCpf')}</p>
      <label className="form-field">
        <span>{t('showcase.stays.invoiceCpfLabel')}</span>
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={14} value={cpf} onChange={(event) => setCpf(event.target.value)} />
        <small>{t('showcase.stays.invoiceCpfHint')}</small>
      </label>
      <button type="button" className="stay-action" disabled={isBusy || cpf.replace(/\D/gu, '').length < 11} onClick={submit}><span>{t('showcase.stays.invoiceCpfSend')}</span></button>
      {error !== undefined && <p className="stay-hint" role="alert"><Icon name="x-circle" />{error}</p>}
    </div>
  );
}

type InvoiceCardProps = { readonly invoice: GuestInvoice; readonly code: string; readonly isSent: boolean; readonly onSent: () => void };

function InvoiceCard({ invoice, code, isSent, onSent }: InvoiceCardProps): ReactNode {
  const [downloadError, setDownloadError] = useState<string | undefined>(undefined);
  const view = STATUS_VIEW[invoice.status];
  const download = (kind: 'pdf' | 'xml'): void => {
    setDownloadError(undefined);
    publicApi.downloadInvoiceFile({ code, invoiceId: invoice.id, kind, number: invoice.number }).catch((failure: unknown) => setDownloadError(describeError(failure)));
  };
  return (
    <li className="stay-invoice">
      <div className="stay-invoice-head">
        <span className={`status-pill ${view.className}`}><Icon name={view.icon} />{t(view.labelKey)}</span>
        {invoice.status === 'authorized' && <span>{t('showcase.stays.invoiceNumber', { number: invoice.number ?? '' })} · <Price cents={invoice.amountCents} /></span>}
      </div>
      {invoice.status === 'authorized' && (
        <div className="stay-actions">
          {invoice.hasPdf && <button type="button" className="stay-action" onClick={() => download('pdf')}><Icon name="download" /><span>{t('showcase.stays.invoicePdf')}</span></button>}
          {invoice.hasXml && <button type="button" className="stay-action" onClick={() => download('xml')}><Icon name="download" /><span>{t('showcase.stays.invoiceXml')}</span></button>}
        </div>
      )}
      {downloadError !== undefined && <p className="stay-hint" role="alert"><Icon name="x-circle" />{downloadError}</p>}
      {invoice.status === 'pending' && <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.invoicePending')}</p>}
      {(invoice.status === 'rejected' || invoice.status === 'failed') && <p className="stay-hint"><Icon name="x-circle" />{t('showcase.stays.invoiceFailed')}</p>}
      {invoice.status === 'cancelled' && <p className="stay-hint"><Icon name="x" />{t('showcase.stays.invoiceCancelled')}</p>}
      {invoice.status === 'needs_taker_document' && !isSent && <TakerCpfForm onSent={onSent} />}
      {invoice.status === 'needs_taker_document' && isSent && <p className="stay-hint"><Icon name="check" />{t('showcase.stays.invoiceCpfSent')}</p>}
    </li>
  );
}

// The notes of one reservation in "Minha conta". The block always exists with a fixed-height header (title, one line of alert, summary pill),
// so loading and any number of notes move nothing; the list lives in a collapsed panel the guest opens. A note that needs action opens the
// panel only by click on its header.
export function StayInvoices({ stay }: StayInvoicesProps): ReactNode {
  const [invoices, setInvoices] = useState<readonly GuestInvoice[] | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);
  const [isSent, setIsSent] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    let isCurrent = true;
    publicApi.fetchReservationInvoices(stay.code).then((list) => { if (isCurrent) setInvoices(list); }).catch(() => { if (isCurrent) setInvoices([]); });
    return () => { isCurrent = false; };
  }, [stay.code, reloadKey]);

  const summary = invoices === undefined ? undefined : summarizeInvoices(invoices);
  const alertKey = summary?.alert;

  const topView = summary?.top === undefined ? undefined : STATUS_VIEW[summary.top];
  const pill = summary === undefined
    ? <span className="stay-invoices-pill skeleton" aria-hidden="true" />
    : summary.pill === 'none'
      ? <span className="stay-invoices-pill status-pill is-cancelled">{t('showcase.stays.invoicesNone')}</span>
      : topView !== undefined && (
        <span className={`stay-invoices-pill status-pill ${topView.className}`}>
          <Icon name={topView.icon} />{summary.pill === 'count' ? t('showcase.stays.invoicesCount', { count: summary.count }) : t(topView.labelKey)}
        </span>
      );
  const alertText = alertKey === 'needs-document' ? t('showcase.stays.invoiceAlertNeedsCpf') : alertKey === 'failed' ? t('showcase.stays.invoiceAlertFailed') : '';

  return (
    <section className={`stay-payment stay-invoices${isOpen ? ' is-open' : ''}`}>
      <h4 className="stay-invoices-heading">
        <button type="button" className="stay-invoices-trigger" id={`${id}-trigger`} aria-expanded={isOpen} aria-controls={`${id}-panel`} disabled={invoices === undefined || invoices.length === 0} onClick={() => setIsOpen((open) => !open)}>
          <span className="stay-invoices-text">
            <span className="stay-invoices-title">{t('showcase.stays.invoiceTitle')}</span>
            <span className={`stay-invoices-alert${summary === undefined ? ' skeleton' : ''}`} role={alertKey === undefined ? undefined : 'status'}>{alertText}</span>
          </span>
          {pill}
          <Icon name="chevron-down" />
        </button>
      </h4>
      <div className="stay-invoices-panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-trigger`} hidden={!isOpen}>
        <ul className="stay-invoices-list">
          {sortInvoices(invoices ?? []).map((invoice) => <InvoiceCard key={invoice.id} invoice={invoice} code={stay.code} isSent={isSent} onSent={() => { setIsSent(true); setReloadKey((key) => key + 1); }} />)}
        </ul>
      </div>
    </section>
  );
}
