// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { GuestOrder } from '../../api/types';
import { formatIsoDay } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { Price } from './Price';

const ORDER_STATUS_STYLE: Readonly<Record<GuestOrder['status'], { readonly className: string; readonly icon: string }>> = {
  pending: { className: 'is-pending', icon: 'clock' },
  confirmed: { className: 'is-confirmed', icon: 'check-circle' },
  delivered: { className: 'is-confirmed', icon: 'utensils' },
  cancelled: { className: 'is-cancelled', icon: 'x-circle' },
};

type StayOrdersProps = { readonly orders: readonly GuestOrder[]; readonly changedCodes: ReadonlySet<string>; readonly title?: string };

// The orders of one stay: what was asked, for when, the total and where it stands (the pill glows once when the status just changed).
export function StayOrders({ orders, changedCodes, title = t('showcase.stays.orders.title') }: StayOrdersProps): ReactNode {
  if (orders.length === 0) return null;
  return (
    <section className="stay-orders" aria-label={title}>
      <h4><Icon name="utensils" />{title}</h4>
      <ul>
        {orders.map((order) => {
          const style = ORDER_STATUS_STYLE[order.status];
          return (
            <li key={order.code} className="stay-order">
              <div className="stay-order-head">
                <span className="stay-order-code">{order.code}</span>
                <span key={order.status} className={`status-chip ${style.className}${changedCodes.has(order.code) ? ' is-changed' : ''}`}><Icon name={style.icon} />{t(`showcase.stays.orders.status.${order.status}`)}</span>
              </div>
              <p className="stay-hint">{t('showcase.stays.orders.for', { date: formatIsoDay(order.scheduledFor), time: order.scheduledTime, people: order.people })}</p>
              <ul className="stay-order-items">
                {order.items.map((item, index) => <li key={`${item.name}-${index}`}>{item.quantity}× {item.name}{item.note ? ` · ${item.note}` : ''}</li>)}
              </ul>
              <p className="stay-order-total"><span>{t('showcase.stays.orders.total')}</span><strong><Price cents={order.totalCents} /></strong></p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
