// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PaymentIntent, StripeElements } from '@stripe/stripe-js';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi, type CardPayer, type SavedCard } from '../api/publicApi';
import { useGuest } from '../context/GuestContext';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { formatCurrencyCents } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { preselectedCardOf } from '../lib/savedCards';
import { BrandIcon } from '../components/BrandIcon';
import { CountrySelect } from '../showcase/components/CountrySelect';
import { Icon } from '../showcase/components/Icon';
import { DEFAULT_COUNTRY } from '../lib/countries';
import { SavedCardChip } from '../showcase/components/SavedCardChip';
import { loadStripeFor, stripeLocaleOf } from './stripeLoader';

// `payer`: who pays (the hold's status token or the signed-in guest); without it there are no saved cards and nothing to save.
type StripePaymentFormProps = {
  readonly publishableKey: string;
  readonly clientSecret: string;
  readonly amountCents: number;
  readonly purpose: string;
  readonly payer?: CardPayer | undefined;
  readonly onPaid?: (() => void) | undefined;
};
type Phase = 'loading' | 'ready' | 'paying' | 'approved' | 'analysis' | 'unavailable';
const NEW_CARD = 'new';

function cssVariable(name: string, fallback: string): string {
  const value = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

// Stripe's own text for the person paying (already in their language) only for card and form errors; anything else gets ours. Never logged.
function refusalOf(error: { readonly type?: string; readonly message?: string }): string {
  return error.type === 'card_error' || error.type === 'validation_error' ? (error.message ?? t('payment.stripe.refused')) : t('payment.stripe.refused');
}

const billingOf = (country: string): { billing_details: { address: { country: string } } } => ({ billing_details: { address: { country } } });

const phaseOfIntent = (intent: PaymentIntent | undefined): Phase => (intent?.status === 'processing' ? 'analysis' : 'approved');

// Card, Apple Pay and Google Pay in the page: Stripe's Payment Element draws the fields in its own frames, so the card number never touches our pages or our server.
// A signed-in guest also sees the saved cards (the default one already chosen) and may save the card typed now; a saved card is charged by the server and,
// when the bank asks for 3-D Secure, finished here with Stripe.js. Paying never confirms the reservation by itself: the server waits for the signed notice.
export function StripePaymentForm({ publishableKey, clientSecret, amountCents, purpose, payer, onPaid }: StripePaymentFormProps): ReactNode {
  const formId = useId();
  const mountRef = useRef<HTMLDivElement>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const walletRef = useRef<HTMLDivElement>(null);
  const payWithWalletRef = useRef<() => Promise<void>>(async () => undefined);
  const [hasWallet, setHasWallet] = useState(false);
  const { guest } = useGuest();
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('');
  const [savedCards, setSavedCards] = useState<readonly SavedCard[]>([]);
  const [choice, setChoice] = useState<string>(NEW_CARD);
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const countryRef = useRef(country);
  countryRef.current = country;
  const [isSaveAsked, setIsSaveAsked] = useState(false);
  const [isCardSaved, setIsCardSaved] = useState(false);
  const [hasMovedCards, setHasMovedCards] = useState(false);
  const hasChosenRef = useRef(false);
  const canUseSavedCards = guest !== undefined && payer !== undefined;
  const chosenCard = savedCards.find((card) => card.id === choice);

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
      const element = elements.create('payment', {
        layout: 'tabs', wallets: { applePay: 'auto', googlePay: 'auto' },
        // The country is asked above, in the house select (searchable, with flags); Stripe's own is a plain native list. It is handed back at confirm.
        fields: { billingDetails: { address: { country: 'never' } } },
      });
      element.on('ready', () => { if (isActive) setPhase((current) => (current === 'loading' ? 'ready' : current)); });
      element.on('loaderror', () => { if (isActive) setPhase('unavailable'); });
      element.mount(mountRef.current);
      elementsRef.current = elements;
      // Google Pay / Apple Pay buttons on their own: they stay one tap away while a saved card is chosen and the card fields are hidden.
      if (walletRef.current) {
        const wallet = elements.create('expressCheckout', { paymentMethods: { applePay: 'auto', googlePay: 'auto', link: 'never', amazonPay: 'never', paypal: 'never' }, buttonHeight: 44 });
        wallet.on('ready', (event) => { if (isActive) setHasWallet(Object.values(event.availablePaymentMethods ?? {}).some(Boolean)); });
        wallet.on('confirm', () => { if (isActive) void payWithWalletRef.current(); });
        wallet.mount(walletRef.current);
      }
    });
    return () => {
      isActive = false;
      elementsRef.current?.getElement('payment')?.destroy();
      elementsRef.current?.getElement('expressCheckout')?.destroy();
      elementsRef.current = null;
    };
  }, [publishableKey, clientSecret]);

  // Signed in: the saved cards, the default one already chosen (unless the guest picked something first).
  useEffect(() => {
    if (!canUseSavedCards) { setSavedCards([]); setChoice(NEW_CARD); return undefined; }
    let isActive = true;
    publicApi.fetchSavedCards('stripe').then((cards) => {
      if (!isActive) return;
      setSavedCards(cards);
      if (cards.length === 0) void publicApi.fetchSavedCards('asaas').then((others) => { if (isActive) setHasMovedCards(others.length > 0); }).catch(() => undefined);
      const preselected = preselectedCardOf(cards);
      if (preselected !== undefined && !hasChosenRef.current) setChoice(preselected.id);
    }).catch(() => undefined);
    return () => { isActive = false; };
  }, [canUseSavedCards]);

  useEffect(() => { if (phase === 'approved' || phase === 'analysis') resultRef.current?.focus(); }, [phase]);

  function choose(id: string): void {
    hasChosenRef.current = true;
    setChoice(id);
    setMessage('');
  }

  function finish(next: Phase): void {
    setPhase(next);
    onPaid?.();
  }

  async function payWithSavedCard(card: SavedCard): Promise<void> {
    if (payer === undefined) return;
    const result = await publicApi.paySavedCard(payer, card.id, purpose);
    if (result.outcome !== 'action') {
      finish(result.outcome);
      return;
    }
    // The bank asks the guest to authenticate: Stripe.js opens its own window for it, on this page.
    const stripe = await loadStripeFor(publishableKey);
    if (!stripe) throw new Error('stripe unavailable');
    const authenticated = await stripe.handleNextAction({ clientSecret: result.clientSecret });
    if (authenticated.error) {
      setPhase('ready');
      setMessage(refusalOf(authenticated.error));
      return;
    }
    finish(phaseOfIntent(authenticated.paymentIntent));
  }

  async function payWithNewCard(): Promise<void> {
    const elements = elementsRef.current;
    const stripe = await loadStripeFor(publishableKey);
    if (!elements || !stripe) return;
    // First, inside the click: validates the fields and opens the wallet sheet (Apple Pay needs the user's gesture).
    const checked = await elements.submit();
    if (checked.error) {
      setPhase('ready');
      setMessage(refusalOf(checked.error));
      return;
    }
    const isSaving = isSaveAsked && canUseSavedCards && payer !== undefined;
    if (isSaving) {
      await publicApi.prepareCardSaving(payer, purpose);
      await elements.fetchUpdates();
    }
    // `if_required`: card and wallets finish here; only a bank that demands its own page leaves and comes back to this same address.
    const result = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: window.location.href, payment_method_data: billingOf(countryRef.current) } });
    if (result.error) {
      setPhase('ready');
      setMessage(refusalOf(result.error));
      return;
    }
    if (isSaving) {
      const remembered = await publicApi.rememberCard(payer, purpose).catch(() => ({ savedCard: null }));
      setIsCardSaved(remembered.savedCard !== null);
    }
    finish(phaseOfIntent(result.paymentIntent));
  }

  // The wallet sheet already validated everything: confirm the same PaymentIntent with it.
  async function payWithWallet(): Promise<void> {
    const elements = elementsRef.current;
    const stripe = await loadStripeFor(publishableKey);
    if (!elements || !stripe) return;
    setPhase('paying');
    setMessage('');
    try {
      const result = await stripe.confirmPayment({ elements, clientSecret, redirect: 'if_required', confirmParams: { return_url: window.location.href, payment_method_data: billingOf(countryRef.current) } });
      if (result.error) { setPhase('ready'); setMessage(refusalOf(result.error)); return; }
      finish(phaseOfIntent(result.paymentIntent));
    } catch (failure: unknown) {
      setPhase('ready');
      setMessage(describeError(failure));
    }
  }
  payWithWalletRef.current = payWithWallet;

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (phase !== 'ready') return;
    setPhase('paying');
    setMessage('');
    try {
      if (chosenCard === undefined) await payWithNewCard();
      else await payWithSavedCard(chosenCard);
    } catch (failure: unknown) {
      setPhase('ready');
      setMessage(describeError(failure));
    }
  }

  if (phase === 'approved' || phase === 'analysis') {
    const isApproved = phase === 'approved';
    return (
      <div ref={resultRef} tabIndex={-1} className="card-pay-result is-approved" role="status">
        <Icon name={isApproved ? 'check' : 'clock'} />
        <strong>{t(isApproved ? 'payment.card.approvedTitle' : 'payment.card.analysisTitle')}</strong>
        <p>{t(isApproved ? 'payment.card.approvedText' : 'payment.card.analysisText')}</p>
        {isCardSaved ? <p className="card-pay-saved-note"><Icon name="credit-card" /><span>{t('payment.card.savedNow')}</span></p> : null}
      </div>
    );
  }
  const isBusy = phase === 'paying';
  const amount = formatCurrencyCents(amountCents);
  return (
    <form className="card-pay stripe-pay" aria-labelledby={`${formId}-title`} aria-busy={isBusy} onSubmit={(event) => { void submit(event); }}>
      <h4 id={`${formId}-title`} className="card-pay-title"><Icon name="credit-card" /><span>{t('payment.stripe.title')}</span></h4>
      {savedCards.length === 0 ? null : (
        <fieldset className="saved-cards" disabled={isBusy}>
          <legend>{t('payment.card.savedTitle')}</legend>
          {savedCards.map((card) => (
            <label key={card.id} className={card.isExpired ? 'saved-card-option is-disabled' : 'saved-card-option'}>
              <input type="radio" name={`${formId}-saved`} value={card.id} checked={choice === card.id} disabled={card.isExpired} onChange={() => choose(card.id)} />
              <SavedCardChip card={card} />
            </label>
          ))}
          <label className="saved-card-option">
            <input type="radio" name={`${formId}-saved`} value={NEW_CARD} checked={chosenCard === undefined} onChange={() => choose(NEW_CARD)} />
            <span className="saved-card-chip"><Icon name="credit-card" /><strong>{t('payment.card.otherCardOption')}</strong></span>
          </label>
        </fieldset>
      )}
      {hasMovedCards && savedCards.length === 0 ? <p className="portal-note" role="status"><Icon name="lock" /><span>{t('payment.card.cardsMoved')}</span></p> : null}
      {phase === 'unavailable' ? <p className="portal-note" role="alert">{t('payment.stripe.loadFailed')}</p> : null}
      {/* With a saved card chosen only the wallet buttons show; the card fields come back when "another card" is picked. Both stay mounted so Stripe's frames do not reload. */}
      {chosenCard === undefined ? (
        <div className="stripe-pay-country">
          <label htmlFor={`${formId}-country`}>{t('forms.country.label')}</label>
          <CountrySelect id={`${formId}-country`} value={country} onChange={setCountry} />
        </div>
      ) : null}
      <div ref={mountRef} className="stripe-pay-element" hidden={chosenCard !== undefined} aria-busy={phase === 'loading'} />
      {canUseSavedCards && chosenCard === undefined ? (
        <label className="card-pay-save">
          <input type="checkbox" checked={isSaveAsked} disabled={isBusy} onChange={(event) => setIsSaveAsked(event.target.checked)} />
          <span><strong>{t('payment.card.saveCard')}</strong><small>{t('payment.card.saveCardHint')}</small></span>
        </label>
      ) : null}
      {message ? <p className="card-pay-error" role="alert">{message}</p> : null}
      <button type="submit" className="btn btn-primary" disabled={phase !== 'ready'}>
        <span>{isBusy ? t('payment.stripe.processing') : chosenCard === undefined ? t('payment.stripe.pay') : t('payment.card.submitSaved', { amount, last4: chosenCard.last4 })}</span>
      </button>
      <p className="stripe-pay-secure"><Icon name="lock" /><span>{t('payment.stripe.secure')}</span></p>
      {/* The wallet buttons come last, apart from the card: with a saved card chosen they are a second way to pay; with a new card the Payment Element already carries them. Always mounted so Stripe's frames do not reload. */}
      {savedCards.length === 0 || chosenCard === undefined || !hasWallet ? null : (
        <p className="stripe-pay-or"><span className="stripe-pay-or-icons"><BrandIcon brand="google" /><BrandIcon brand="apple" /></span><span>{t('payment.card.orPayWith')}</span></p>
      )}
      <div ref={walletRef} className="stripe-pay-wallet" hidden={savedCards.length === 0 || chosenCard === undefined} />
    </form>
  );
}
