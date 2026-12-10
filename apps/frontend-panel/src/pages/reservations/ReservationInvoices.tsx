// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { cancelServiceInvoice, fetchReservationInvoices, issueServiceInvoice, serviceInvoiceFileLink, type ServiceInvoice } from '@/api/fiscalApi';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime } from '@/lib/format';
import { CHARGE_PURPOSE_LABEL } from '@/lib/paymentLabels';
import { INVOICE_STATUS_VIEW } from '@/pages/payments/serviceInvoiceLabels';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

// The service notes (NFS-e) of one reservation: each with its status, the PDF and XML (opened by a 5-minute link), and the button for a paid charge that has no note yet.
export function ReservationInvoices({ reservationId, reloadKey }: { readonly reservationId: string; readonly reloadKey: number }): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const { can } = useAuth();
  const resource = useResource(() => fetchReservationInvoices(reservationId), [reservationId, reloadKey]);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const data = resource.data;

  async function run(id: string, work: () => Promise<unknown>, done: string): Promise<void> {
    setBusyId(id);
    try {
      await work();
      toast.success(done);
      resource.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleOpen(invoice: ServiceInvoice, kind: 'pdf' | 'xml'): Promise<void> {
    const tab = window.open('about:blank', '_blank');
    try {
      const url = await serviceInvoiceFileLink(invoice.id, kind);
      if (tab) { tab.opener = null; tab.location.href = url; } else window.location.assign(url);
    } catch (caught) {
      tab?.close();
      toast.error(errorMessage(caught));
    }
  }

  async function handleCancel(invoice: ServiceInvoice): Promise<void> {
    const isConfirmed = await confirm({ title: 'Cancelar a nota?', message: 'O Asaas pede o cancelamento à prefeitura, que decide. Nem toda prefeitura aceita cancelar por aqui.', confirmLabel: 'Pedir cancelamento' });
    if (isConfirmed) await run(invoice.id, () => cancelServiceInvoice(invoice.id), 'Cancelamento pedido.');
  }

  // Nothing is drawn until the data is known (the block is decided before it renders, so it never appears and disappears).
  if (!data) return null;
  if (data.invoices.length === 0 && data.issuable.length === 0) return null;

  return (
    <section className="detail-section reservation-invoices" aria-labelledby={`invoices-${reservationId}`}>
      <h3 id={`invoices-${reservationId}`}>Nota fiscal</h3>
      <ul className="invoice-list">
        {data.invoices.map((invoice) => {
          const view = INVOICE_STATUS_VIEW[invoice.status] ?? { label: invoice.status, tone: 'gray' as const, icon: 'clock' as const };
          return (
            <li key={invoice.id} className="invoice-row">
              <span><Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip> {formatCents(invoice.amountCents)}{invoice.number ? ` · nº ${invoice.number}` : ''}{invoice.authorizedAt ? ` · ${formatDateTime(invoice.authorizedAt)}` : ''}</span>
              {invoice.statusDescription && invoice.status === 'error' ? <span className="muted" role="status">{invoice.statusDescription}</span> : null}
              <span className="invoice-actions">
                {invoice.hasPdf ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleOpen(invoice, 'pdf')}><Icon name="file" />PDF</button> : null}
                {invoice.hasXml ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleOpen(invoice, 'xml')}><Icon name="download" />XML</button> : null}
                {invoice.status === 'error' ? <button type="button" className="btn btn-secondary btn-small" disabled={busyId === invoice.id} onClick={() => void run(invoice.id, () => issueServiceInvoice(reservationId, invoice.chargeId), 'Nota pedida de novo.')}><Icon name="check" />Tentar de novo</button> : null}
                {invoice.status === 'authorized' && can('company:manage') ? <button type="button" className="btn btn-danger btn-small" disabled={busyId === invoice.id} onClick={() => void handleCancel(invoice)}><Icon name="close" />Cancelar nota</button> : null}
              </span>
            </li>
          );
        })}
        {data.issuable.map((charge) => (
          <li key={charge.chargeId} className="invoice-row">
            <span>{CHARGE_PURPOSE_LABEL[charge.purpose] ?? charge.purpose} recebido: {formatCents(charge.amountCents)}, sem nota</span>
            <span className="invoice-actions"><button type="button" className="btn btn-secondary btn-small" aria-busy={busyId === charge.chargeId} disabled={busyId === charge.chargeId} onClick={() => void run(charge.chargeId, () => issueServiceInvoice(reservationId, charge.chargeId), 'Nota pedida. Ela aparece aqui quando a prefeitura emitir.')}><Icon name="check" />Emitir nota</button></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
