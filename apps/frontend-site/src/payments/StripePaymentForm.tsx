// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StripeElements } from '@stripe/stripe-js';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { loadStripeFor, stripeLocaleOf } from './stripeLoader';

type StripePaymentFormProps = { readonly publishableKey: string; readonly clientSecret: string; readonly onPaid?: (() => void) | undefined };
type Phase = 'loading' | 'ready' | 'paying' | 'approved' | 'refused' | 'unavailable';

function cssVariable(name: string, fallback: string): string {
  const value = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

// Card, Apple Pay and Google Pay in the page: Stripe's Payment Element draws the fields in its own frames, so the card number never touches our pages or our server.
// The wallets appear only where the device and browser offer them (Safari with Apple Pay, Chrome with Google Pay) and on a domain registered in the company's Stripe account.
// Paying here never confirms the reservation by itself: the server waits for the signed notice and reads the payment back from Stripe.
export function StripePaymentForm({ publishableKey, clientSecret, onPaid }: StripePaymentFormProps): ReactNode {
  const formId = useId();
  const mountRef = useRef<HTMLDivElement>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let isActive = true;
    void loadStripeFor(publishableKey).then((stripe) => {
      if (!isActive) return;
      if (!stripe || !mountRef.current) {
        setPhase('unavailable');
        return;
      }
      const elements = stripe.elements({
        clientSecret, locale: stripeLocaleOf(CURRENT_LOCALE),
        appearance: { theme: 'stripe', variables: { colorPrimary: cssVariable('--teal-dark', '#1f5f5b'), colorText: cssVariable('--ink', '#1d1d1b'), borderRadius: '10px' } },
      });
      const element = elements.create('payment', { layout: 'tabs', wallets: { applePay: 'auto', googlePay: 'auto' } });
      element.on('ready', () => { if (isActive) setPhase('ready'); });
      element.on('loaderror', () => { if (isActive) setPhase('unavailable'); });
      element.mount(mountRef.current);
      elementsRef.current = elements;
    });
    return () => {
      isActive = false;
      elementsRef.current?.getElement('payment')?.destroy();
      elementsRef.current = null;
    };
  }, [publishableKey, clientSecret]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const elements = elementsRef.current;
    const stripe = await loadStripeFor(publishableKey);
    if (!elements || !stripe || phase === 'paying') return;
    setPhase('paying');
    setMessage('');
    // `if_required`: card and wallets finish here; only a bank that demands its own page (3-D Secure redirect) leaves and comes back to this same address.
    const result = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: window.location.href } });
    if (result.error) {
      setPhase('refused');
      // Stripe's own text for the person paying (already in their language); never logged.
      setMessage(result.error.type === 'card_error' || result.error.type === 'validation_error' ? (result.error.message ?? t('payment.stripe.refused')) : t('payment.stripe.refused'));
      return;
    }
    setPhase('approved');
    onPaid?.();
  }

  if (phase === 'approved') {
    return (
      <div className="card-pay-result is-approved" role="status">
        <Icon name="check" />
        <p>{t('payment.stripe.approved')}</p>
      </div>
    );
  }
  return (
    <form className="card-pay stripe-pay" aria-labelledby={`${formId}-title`} onSubmit={(event) => { void submit(event); }}>
      <h4 id={`${formId}-title`} className="card-pay-title"><Icon name="credit-card" /><span>{t('payment.stripe.title')}</span></h4>
      {phase === 'unavailable' ? <p className="portal-note" role="alert">{t('payment.stripe.loadFailed')}</p> : null}
      <div ref={mountRef} className="stripe-pay-element" aria-busy={phase === 'loading'} />
      {message ? <p className="card-pay-error" role="alert">{message}</p> : null}
      <button type="submit" className="btn btn-primary" disabled={phase === 'loading' || phase === 'paying' || phase === 'unavailable'}>
        <span>{phase === 'paying' ? t('payment.stripe.processing') : t('payment.stripe.pay')}</span>
      </button>
      <p className="stripe-pay-secure"><Icon name="lock" /><span>{t('payment.stripe.secure')}</span></p>
    </form>
  );
}
