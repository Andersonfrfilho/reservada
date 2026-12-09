// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { GuestOrder } from '../../api/types';
import { formatIsoDay } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { useIsOrderPaymentOnline } from '../../context/SiteContext';
import { Icon } from './Icon';
import { OrderPaymentPanel } from './OrderPaymentPanel';
import { Price } from './Price';

const ORDER_STATUS_STYLE: Readonly<Record<GuestOrder['status'], { readonly className: string; readonly icon: string }>> = {
  pending: { className: 'is-pending', icon: 'clock' },
  confirmed: { className: 'is-confirmed', icon: 'check-circle' },
  delivered: { className: 'is-confirmed', icon: 'utensils' },
  cancelled: { className: 'is-cancelled', icon: 'x-circle' },
};

type StayOrdersProps = { readonly orders: readonly GuestOrder[]; readonly changedCodes: ReadonlySet<string>; readonly title?: string; readonly onChanged?: (() => void) | undefined };

// An order that can still be paid online: not cancelled, not delivered and not paid yet. What it shows depends on where its money stands.
function OrderPayment({ order, isOnlineAvailable, onChanged }: { readonly order: GuestOrder; readonly isOnlineAvailable: boolean; readonly onChanged?: (() => void) | undefined }): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const { status } = order.payment;
  const isClosed = order.status === 'cancelled' || order.status === 'delivered';
  if (status === 'paid') return <p className="stay-order-pay"><span className="status-chip is-confirmed order-pay-chip is-paid"><Icon name="check-circle" />{t('showcase.stays.orders.payment.paid')}</span></p>;
  if (isClosed || (status === 'on_site' && !isOnlineAvailable)) return null;
  const panelId = `order-pay-${order.code}`;
  return (
    <div className="stay-order-pay">
      <div className="stay-order-head">
        {status === 'awaiting_payment' ? <span className="status-chip is-pending order-pay-chip"><Icon name="clock" />{t('showcase.stays.orders.payment.awaiting')}</span> : <span className="stay-hint">{t('showcase.stays.orders.payment.onSite')}</span>}
        <button type="button" className="stay-action" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen((open) => !open)}>
          <Icon name="receipt" /><span>{t(status === 'awaiting_payment' ? 'showcase.stays.orders.payment.pay' : 'showcase.stays.orders.payment.payOnline')}</span>
        </button>
      </div>
      {isOpen && <div id={panelId} className="reveal-in"><OrderPaymentPanel code={order.code} onPaid={onChanged} onChangedToOnSite={onChanged} /></div>}
    </div>
  );
}

// The orders of one stay: what was asked, for when, the total and where it stands (the pill glows once when the status just changed).
export function StayOrders({ orders, changedCodes, title = t('showcase.stays.orders.title'), onChanged }: StayOrdersProps): ReactNode {
  const isOnlineAvailable = useIsOrderPaymentOnline();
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
              <OrderPayment order={order} isOnlineAvailable={isOnlineAvailable} onChanged={onChanged} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
