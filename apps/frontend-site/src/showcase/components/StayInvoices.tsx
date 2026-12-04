// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestInvoice } from '../../api/types';
import { formatIsoDay } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { Price } from './Price';

// The notes already issued for this stay, each with its PDF and XML (links valid for a few minutes, asked again on every visit).
export function StayInvoices({ code }: { readonly code: string }): ReactNode {
  const [invoices, setInvoices] = useState<readonly GuestInvoice[]>([]);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchGuestInvoices(code).then((found) => { if (isActive) setInvoices(found); }).catch(() => { if (isActive) setInvoices([]); });
    return () => { isActive = false; };
  }, [code]);

  if (invoices.length === 0) return null;
  return (
    <section className="stay-invoices" aria-label={t('showcase.stays.invoices.title')}>
      <h4><Icon name="receipt" />{t('showcase.stays.invoices.title')}</h4>
      <ul>
        {invoices.map((invoice) => (
          <li key={invoice.id} className="stay-invoice">
            <span>{invoice.number ? t('showcase.stays.invoices.number', { number: invoice.number }) : t('showcase.stays.invoices.unnumbered')}
              {invoice.authorizedAt ? ` · ${formatIsoDay(invoice.authorizedAt.slice(0, 10))}` : ''} · <Price cents={invoice.amountCents} /></span>
            <span className="stay-invoice-files">
              {invoice.pdfUrl ? <a className="stay-action" href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer"><Icon name="download" /><span>PDF</span></a> : null}
              {invoice.xmlUrl ? <a className="stay-action" href={invoice.xmlUrl} target="_blank" rel="noopener noreferrer"><Icon name="download" /><span>XML</span></a> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
