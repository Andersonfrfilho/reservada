// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { ApiError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { PaymentLinkView } from '../api/types';
import { BrandImage } from '../components/BrandImage';
import { useSiteName } from '../context/SiteContext';
import { useCompanyTimeZone } from '../context/useCompanyTimeZone';
import { usePaymentWatch } from '../hooks/usePaymentWatch';
import { t } from '../i18n/messages';
import { formatDate } from '../lib/format';
import { formatHoldDeadline } from '../lib/holdDeadline';
import { readPayLinkKey } from '../lib/payLinkSession';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';
import { PaymentStepBoundary } from '../showcase/components/PaymentStepBoundary';
import { PaymentSwitchSkeleton } from '../showcase/components/PaymentSwitchSkeleton';
import { paymentStepOf } from '../showcase/paymentStep';

import '../styles/pay-link.css';

// The payments component (and its styles) loads only when there is something to pay.
const PaymentStep = lazy(async () => ({ default: (await import('../showcase/components/PaymentStep')).PaymentStep }));

type LinkState =
  | { readonly status: 'loading' }
  | { readonly status: 'invalid' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly view: PaymentLinkView };

// The page behind the link sent by e-mail or chat after a booking: it opens the payment of that one reservation with no sign-in and no sign-up.
// The signed token in the link is the only key; nothing of the guest's account shows here. The content is decided before it is drawn: a skeleton of the final size
// holds the place until the server answers, and then the one right block fades in (no block is shown to be swapped or removed after).
export function PayLinkPage(): ReactNode {
  const location = useLocation();
  const navigate = useNavigate();
  const siteName = useSiteName();
  const timeZone = useCompanyTimeZone();
  // Read once, on the first render: the address is cleaned right after, and a reload finds the same key in the tab's session.
  const [key] = useState(() => readPayLinkKey({ search: location.search, storage: window.sessionStorage }));
  const [state, setState] = useState<LinkState>(key === undefined ? { status: 'invalid' } : { status: 'loading' });
  const [isPaidHere, setIsPaidHere] = useState(false);

  useEffect(() => {
    document.title = t('payment.link.docTitle', { siteName });
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.append(robots);
    return () => robots.remove();
  }, [siteName]);

  // The token leaves the address bar as soon as it is kept.
  useEffect(() => {
    if (location.search !== '') navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    if (key === undefined) return undefined;
    let isActive = true;
    publicApi.fetchPaymentLink(key)
      .then((view) => { if (isActive) setState({ status: 'ready', view }); })
      .catch((caught: unknown) => { if (isActive) setState({ status: caught instanceof ApiError && caught.status === 404 ? 'invalid' : 'failed' }); });
    return () => { isActive = false; };
  }, [key]);

  const view = state.status === 'ready' ? state.view : undefined;
  const { outcome, status: settledStatus } = usePaymentWatch({ code: view?.code ?? '', token: key?.token, isActive: view !== undefined && view.status === 'awaiting_payment' });
  const isPaid = isPaidHere || outcome === 'paid' || view?.status === 'payment_confirming' || view?.status === 'confirmed';
  const isClosed = !isPaid && (outcome === 'expired' || (view !== undefined && view.status !== 'awaiting_payment'));
  const deadline = formatHoldDeadline({ expiresAt: view?.hold?.expiresAt, timeZone });
  const dates = view === undefined ? '' : view.checkOut && view.checkOut !== view.checkIn ? `${formatDate(view.checkIn)} – ${formatDate(view.checkOut)}` : formatDate(view.checkIn);
  const step = view === undefined ? undefined : paymentStepOf(view.payment, view.hold?.paymentMethod);
  const isConfirmed = isPaid && (settledStatus === 'confirmed' || view?.status === 'confirmed');

  return (
    <div className="showcase account-page js-motion pay-link-page">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={t('account.page.backToSite', { siteName })}><BrandImage variant="mark" alt="" /><span>{siteName}</span></Link>
      </header>
      <main className="account-main" id="accountMain">
        <section className="login-card pay-link-card" aria-labelledby="payLinkTitle" aria-busy={state.status === 'loading'}>
          {state.status === 'loading' ? <PayLinkSkeleton /> : (
            <div className="reveal-in">
              {state.status === 'invalid' || state.status === 'failed' ? (
                <>
                  <h1 id="payLinkTitle">{t('payment.link.invalidTitle')}</h1>
                  <p className="empty-note" role="alert"><Icon name="x-circle" />{t(state.status === 'invalid' ? 'payment.link.invalid' : 'payment.link.unavailable')}</p>
                  <div className="checkout-actions">
                    <Link className="btn btn-primary" to="/conta"><Icon name="user" /><span>{t('payment.link.goToAccount')}</span></Link>
                    <Link className="btn btn-ghost" to="/"><span>{t('payment.link.backToSite')}</span></Link>
                  </div>
                </>
              ) : view !== undefined && (
                <>
                  <h1 id="payLinkTitle">{isPaid ? t('reservation.paymentWatch.paidTitle') : t('payment.link.heading')}</h1>
                  <dl className="pay-link-summary">
                    <div><dt>{t('payment.link.code')}</dt><dd><strong>{view.code}</strong>{view.packageName ? ` · ${view.packageName}` : ''}</dd></div>
                    <div><dt>{t('payment.link.dates')}</dt><dd>{dates}</dd></div>
                  </dl>
                  {isPaid ? (
                    <p className="portal-note" role="status"><Icon name="check" /><span>{t(isConfirmed ? (view.hold !== undefined && view.hold !== null && view.hold.balanceCents > 0 ? 'reservation.paymentWatch.paidText' : 'reservation.paymentWatch.paidTextFull') : 'reservation.paymentWatch.clearingText')}</span></p>
                  ) : isClosed ? (
                    <p className="portal-note is-refused" role="status"><Icon name="message" /><span>{t('reservation.paymentWatch.expiredText')}</span></p>
                  ) : (
                    <>
                      <p className="pay-link-intro">{t('payment.link.intro')}</p>
                      {step?.kind === 'boletoLater'
                        ? <p className="portal-note" role="status"><Icon name="message" /><span>{t('payment.link.boletoNote')}</span></p>
                        : key !== undefined && (
                          <PaymentStepBoundary>
                            <Suspense fallback={<PaymentSwitchSkeleton />}>
                              <PaymentStep payment={view.payment} method={view.hold?.paymentMethod} onPaid={() => setIsPaidHere(true)} payer={{ mode: 'token', code: view.code, token: key.token }} />
                            </Suspense>
                          </PaymentStepBoundary>
                        )}
                      {deadline === undefined ? null : <p className="portal-note"><Icon name="message" /><span>{t('payment.link.deadline', { deadline })}</span></p>}
                    </>
                  )}
                  <div className="checkout-actions">
                    <Link className="btn btn-primary" to={`/conta?reserva=${encodeURIComponent(view.code)}`}><Icon name="user" /><span>{t('payment.link.goToAccount')}</span></Link>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </main>
      <footer className="site-footer"><AdaAttribution /></footer>
    </div>
  );
}

// The size of the finished page (heading, two summary lines, the payment area), so nothing moves when the answer arrives.
function PayLinkSkeleton(): ReactNode {
  return (
    <div className="pay-link-skeleton" role="status">
      <span className="sr-only">{t('payment.link.loading')}</span>
      <i className="skeleton skeleton-pay-title" aria-hidden="true" />
      <i className="skeleton skeleton-pay-line" aria-hidden="true" />
      <i className="skeleton skeleton-pay-line" aria-hidden="true" />
      <PaymentSwitchSkeleton />
    </div>
  );
}
