// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { formatBrl } from '../buildOffers';
import type { DraftLine } from './DishPicker';
import { Icon } from './Icon';

type OrderSummaryProps = { readonly lines: readonly DraftLine[]; readonly totalCents: number; readonly onRemove?: (id: string) => void };

// Chosen dishes with their subtotal; the total is paid at the establishment.
export function OrderSummary({ lines, totalCents, onRemove }: OrderSummaryProps): ReactNode {
  if (lines.length === 0) return <p className="dish-hint"><Icon name="utensils" />{t('booking.orderSummary.empty')}</p>;
  return (
    <div className="order-summary">
      <ul className="order-summary-list">
        {lines.map((line) => (
          <li key={line.id}>
            <span className="order-summary-name"><strong>{line.quantity}×</strong> {line.name}{line.note !== '' && <small>{line.note}</small>}</span>
            <span className="order-summary-price">{formatBrl(line.subtotalCents)}</span>
            {onRemove !== undefined && <button type="button" className="icon-button" aria-label={t('booking.orderSummary.remove', { name: line.name })} onClick={() => onRemove(line.id)}><Icon name="x" /></button>}
          </li>
        ))}
      </ul>
      <p className="order-summary-total"><span>{t('booking.orderSummary.total')} <small>{t('booking.orderSummary.paidOnSite')}</small></span><strong>{formatBrl(totalCents)}</strong></p>
    </div>
  );
}
