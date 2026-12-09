// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PaymentIntent, StripeElements } from '@stripe/stripe-js';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import { BrandIcon } from '../components/BrandIcon';
import { loadStripeFor, stripeLocaleOf } from './stripeLoader';

const WALLET_CHECK_LIMIT_MS = 8000;

type StripeWalletButtonsProps = { readonly publishableKey: string; readonly clientSecret: string; readonly onPaid?: (() => void) | undefined };

// Apple Pay and Google Pay only, through Stripe, next to the card paid on Asaas. Nothing is drawn when the device has no wallet. Paying never confirms the reservation by itself: the server waits for the signed notice.
export function StripeWalletButtons({ publishableKey, clientSecret, onPaid }: StripeWalletButtonsProps): ReactNode {
  const mountRef = useRef<HTMLDivElement>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  // checking: a skeleton of the final size holds the place; ready: the buttons; leaving: the block folds away smoothly; gone: nothing drawn (no wallet on this device).
  const [phase, setPhase] = useState<'checking' | 'ready' | 'leaving' | 'gone'>('checking');
  const [message, setMessage] = useState('');
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    let isActive = true;
    const giveUp = (): void => { if (isActive) setPhase((current) => (current === 'checking' ? 'leaving' : current)); };
    const patience = setTimeout(giveUp, WALLET_CHECK_LIMIT_MS);
    void loadStripeFor(publishableKey).then((stripe) => {
      if (!isActive) return;
      if (!stripe || !mountRef.current) { giveUp(); return; }
      const elements = stripe.elements({ clientSecret, locale: stripeLocaleOf(CURRENT_LOCALE) });
      const wallet = elements.create('expressCheckout', { paymentMethods: { applePay: 'auto', googlePay: 'auto', link: 'never', amazonPay: 'never', paypal: 'never' }, buttonHeight: 44 });
      wallet.on('ready', (event) => { if (isActive) setPhase(Object.values(event.availablePaymentMethods ?? {}).some(Boolean) ? 'ready' : 'leaving'); });
      wallet.on('confirm', () => {
        void stripe.confirmPayment({ elements, clientSecret, redirect: 'if_required', confirmParams: { return_url: window.location.href } }).then((result) => {
          if (!isActive) return;
          if (result.error) { setMessage(result.error.type === 'card_error' ? (result.error.message ?? t('payment.stripe.refused')) : t('payment.stripe.refused')); return; }
          setIsDone((result.paymentIntent as PaymentIntent | undefined) !== undefined);
          onPaid?.();
        }).catch((failure: unknown) => { if (isActive) setMessage(describeError(failure)); });
      });
      wallet.mount(mountRef.current);
      elementsRef.current = elements;
    }, giveUp);
    return () => {
      isActive = false;
      clearTimeout(patience);
      elementsRef.current?.getElement('expressCheckout')?.destroy();
      elementsRef.current = null;
    };
  }, [publishableKey, clientSecret, onPaid]);

  useEffect(() => {
    if (phase !== 'leaving') return undefined;
    const timer = setTimeout(() => setPhase('gone'), 300);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === 'gone') return null;
  return (
    <div className={`wallet-pay is-${phase}`} aria-busy={phase === 'checking'}>
      {phase === 'checking' ? (
        <div className="wallet-pay-skeleton" role="status" aria-label={t('payment.wallet.loading')}>
          <span className="skeleton-line wallet-skeleton-title" />
          <span className="skeleton-line wallet-skeleton-button" />
        </div>
      ) : null}
      <p className="wallet-pay-title" hidden={phase !== 'ready'}>
        <span className="wallet-pay-icons"><BrandIcon brand="google" /><BrandIcon brand="apple" /></span>
        <span>{t('payment.wallet.title')}</span>
      </p>
      <div ref={mountRef} className="wallet-pay-mount" />
      {message === '' ? null : <p className="form-error" role="alert">{message}</p>}
      {isDone ? <p className="portal-note" role="status">{t('payment.wallet.sent')}</p> : null}
    </div>
  );
}
