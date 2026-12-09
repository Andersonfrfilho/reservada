// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { OrderPayMethod, OrderPayment } from '../../api/types';
import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { PaymentStepBoundary } from './PaymentStepBoundary';
import { PaymentSwitchSkeleton } from './PaymentSwitchSkeleton';
import { paymentStepOf } from '../paymentStep';

import '../../styles/showcase/order-payment.css';

// The payments component (and its styles) is fetched only when a guest actually goes to pay.
const PaymentStep = lazy(async () => ({ default: (await import('./PaymentStep')).PaymentStep }));

const POLL_INTERVAL_MS = 5000;
const METHODS: readonly OrderPayMethod[] = ['pix', 'card'];
const METHOD_ICON: Readonly<Record<OrderPayMethod, 'qr' | 'credit-card'>> = { pix: 'qr', card: 'credit-card' };
const CONFETTI_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

type OrderPaymentPanelProps = {
  readonly code: string;
  // Told once when the order turns out paid (here or by the gateway's notice), so the list around it can refresh.
  readonly onPaid?: (() => void) | undefined;
  // Told when the order goes back to being paid at the restaurant.
  readonly onChangedToOnSite?: (() => void) | undefined;
};

type Busy = OrderPayMethod | 'on-site' | undefined;

// The online payment of one dish order: Pix or card through the same screens as the stay, the way can be swapped, and it goes back to "pay at the restaurant" until it is paid.
// The area keeps the height of the skeleton while it loads and while a new charge is made, so nothing jumps.
export function OrderPaymentPanel({ code, onPaid, onChangedToOnSite }: OrderPaymentPanelProps): ReactNode {
  const [view, setView] = useState<OrderPayment | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<Busy>(undefined);
  const hasToldPaid = useRef(false);

  const apply = useCallback((next: OrderPayment): void => {
    setView(next);
    if (next.status === 'paid' && !hasToldPaid.current) {
      hasToldPaid.current = true;
      onPaid?.();
    }
  }, [onPaid]);

  const reload = useCallback(async (): Promise<void> => {
    try {
      apply(await publicApi.fetchOrderPayment(code));
    } catch (failure: unknown) {
      setError(describeError(failure));
    }
  }, [apply, code]);

  useEffect(() => { void reload(); }, [reload]);

  // While the money is awaited, ask every few seconds (only with the tab in front); a failed check is just "not yet".
  const isAwaiting = view?.status === 'awaiting_payment';
  useEffect(() => {
    if (!isAwaiting) return undefined;
    const check = (): void => { if (document.visibilityState !== 'hidden') void publicApi.fetchOrderPayment(code).then(apply, () => undefined); };
    const timer = window.setInterval(check, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [apply, code, isAwaiting]);

  async function run(action: Busy, call: () => Promise<OrderPayment>): Promise<void> {
    setBusy(action);
    setError(undefined);
    try {
      const next = await call();
      apply(next);
      if (action === 'on-site') onChangedToOnSite?.();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setBusy(undefined);
    }
  }

  // The form that took the payment tells us right away; the gateway's notice follows, so read again now and once more shortly after.
  const handleFormPaid = (): void => {
    void reload();
    window.setTimeout(() => void reload(), 3000);
  };

  if (view === undefined) return <div className="order-payment" aria-live="polite">{error === undefined ? <PaymentSwitchSkeleton /> : <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}</div>;

  if (view.status === 'paid') {
    return (
      <div className="order-payment is-paid" role="status">
        <div className="success-burst is-celebrating" aria-hidden="true">
          <svg className="success-check" viewBox="0 0 52 52">
            <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
            <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
          </svg>
          {CONFETTI_ANGLES.map((angle, index) => <span key={angle} className="success-spark" style={{ '--spark-angle': `${angle}deg`, '--spark-index': index } as CSSProperties} />)}
        </div>
        <h3 tabIndex={-1}>{t('payment.order.paidTitle')}</h3>
        <p className="portal-note"><Icon name="check" /><span>{t('payment.order.paidText', { amount: formatCurrencyCents(view.payment?.charges.find((charge) => charge.status === 'approved')?.amountCents ?? view.totalCents) })}</span></p>
      </div>
    );
  }

  const step = paymentStepOf(view.payment ?? undefined, view.method ?? undefined);
  const hasOpenCharge = view.status === 'awaiting_payment' && step.kind === 'pay';
  const methods = METHODS.filter((method) => method !== view.method || !hasOpenCharge);
  const isBusy = busy !== undefined;
  return (
    <div className="order-payment" aria-busy={isBusy}>
      <p className="portal-note"><Icon name="receipt" /><span><strong>{t(hasOpenCharge ? 'payment.order.payingTitle' : 'payment.order.chooseTitle')}</strong> {t(hasOpenCharge ? 'payment.order.payingHint' : view.status === 'awaiting_payment' ? 'payment.order.noChargeHint' : 'payment.order.onSiteHint', { total: formatCurrencyCents(view.totalCents) })}</span></p>
      {isBusy && busy !== 'on-site' ? <PaymentSwitchSkeleton /> : hasOpenCharge ? (
        <PaymentStepBoundary><Suspense fallback={<PaymentSwitchSkeleton />}><div className="reveal-in" key={view.method ?? 'none'}><PaymentStep key={view.method ?? 'none'} payment={view.payment ?? undefined} method={view.method ?? undefined} onPaid={handleFormPaid} /></div></Suspense></PaymentStepBoundary>
      ) : null}
      {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
      <div className="order-payment-actions">
        {view.isOnlineAvailable && methods.map((method) => (
          <button key={method} type="button" className="btn btn-ghost btn-compact" aria-busy={busy === method} disabled={isBusy} onClick={() => void run(method, () => publicApi.payOrderOnline(code, method))}>
            <Icon name={METHOD_ICON[method]} />
            <span>{busy === method ? t('payment.order.creating') : t(hasOpenCharge ? 'payment.order.switchTo' : 'payment.order.payWith', { method: t(`payment.order.method.${method}`) })}{method === 'pix' && view.pixDiscountPercent > 0 ? <small className="pix-discount-badge"> · {t('payment.order.pixSaving', { percent: view.pixDiscountPercent })}</small> : null}</span>
          </button>
        ))}
        {view.status === 'awaiting_payment' && (
          <button type="button" className="btn btn-ghost btn-compact" aria-busy={busy === 'on-site'} disabled={isBusy} onClick={() => void run('on-site', () => publicApi.payOrderOnSite(code))}>
            <Icon name="utensils" /><span>{t('payment.order.payOnSite')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
