// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { ApiError, describeError } from '../../api/ApiError';
import { publicApi, type AsaasCardPaymentBody, type AsaasCardPaymentResult, type CardPayer, type SavedCard } from '../../api/publicApi';
import type { InstallmentOption } from '../../../../api/src/shared/booking/cardInstallments';
import { useGuest } from '../../context/GuestContext';
import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { formatBrazilianDocument, isValidBrazilianDocument, normalizeBrazilianDocument } from '../../lib/brazilianDocuments';
import { CARD_BRAND_LABEL, cvvLengthOf, detectCardBrand, formatCardNumber, formatExpiry, isExpiryValid, isLuhnValid, maxDigitsOf } from '../../lib/cardBrand';
import { cardFaceOf, issuerOf } from '../../lib/cardIssuer';
import { preselectedCardOf } from '../../lib/savedCards';
import { CaptchaField } from '../../captcha/CaptchaField';
import { readCaptchaToken, spendCaptchaToken } from '../../captcha/captchaToken';
import { CardVisual } from './CardVisual';
import { Icon } from './Icon';
import { SelectMenu } from './SelectMenu';
import { SavedCardChip } from './SavedCardChip';

// `installmentOptions`: how the company lets this amount be split (1x up to its maximum); one option = only in one payment.
type CardPaymentFormProps = { readonly payer: CardPayer; readonly amountCents: number; readonly purpose: string; readonly installmentOptions: readonly InstallmentOption[]; readonly onPaid?: (() => void) | undefined };
type Phase = { readonly kind: 'editing' } | { readonly kind: 'processing' } | { readonly kind: 'approved'; readonly isCardSaved: boolean } | { readonly kind: 'analysis'; readonly isCardSaved: boolean } | { readonly kind: 'refused'; readonly message: string };
const NEW_CARD = 'new';
type Field = 'number' | 'holderName' | 'expiry' | 'cvv' | 'document' | 'postalCode' | 'addressNumber' | 'email';

const digitsOf = (value: string): string => value.replace(/\D/g, '');
const formatPostalCode = (value: string): string => {
  const digits = digitsOf(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};
// The server's field names back to this form's inputs.
const SERVER_FIELD: Readonly<Record<string, Field>> = { 'card.number': 'number', 'card.holderName': 'holderName', 'card.expiryMonth': 'expiry', 'card.expiryYear': 'expiry', 'card.cvv': 'cvv', document: 'document', postalCode: 'postalCode', addressNumber: 'addressNumber', email: 'email' };

// The card typed on the site and paid there (or one the signed-in guest saved before, already selected): an animated card that fills in as the guest types (network, bank colours, flips for the code),
// then the network's answer on this same screen. The card exists only in this component's state and the one request; it is cleared after an answer.
export function CardPaymentForm({ payer, amountCents, purpose, installmentOptions, onPaid }: CardPaymentFormProps): ReactNode {
  const formId = useId();
  const [number, setNumber] = useState('');
  const [holderName, setHolderName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [document, setDocument] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [place, setPlace] = useState<{ readonly street: string; readonly district: string; readonly city: string; readonly state: string } | 'not-found' | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [isEmailAsked, setIsEmailAsked] = useState(false);
  const [isBackShown, setIsBackShown] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [phase, setPhase] = useState<Phase>({ kind: 'editing' });
  const resultRef = useRef<HTMLDivElement>(null);
  const { guest, isChecking } = useGuest();
  const [savedCards, setSavedCards] = useState<readonly SavedCard[]>([]);
  const [hasMovedCards, setHasMovedCards] = useState(false);
  // The form is drawn once, final: until the saved cards are known (or there is no session) a block of the same size waits instead of a form that would turn into another.
  const [isCardsReady, setIsCardsReady] = useState(false);
  // A saved card's id, or a new card typed now.
  const [choice, setChoice] = useState<string>(NEW_CARD);
  const [isSaveAsked, setIsSaveAsked] = useState(false);
  const hasTypedRef = useRef(false);
  const [installments, setInstallments] = useState(1);
  // An option that no longer exists (the amount changed) goes back to one payment.
  const installmentCount = installmentOptions.some((option) => option.count === installments) ? installments : 1;
  const chosenCard = savedCards.find((card) => card.id === choice);

  const digits = digitsOf(number);
  const brand = detectCardBrand(digits);
  const issuer = issuerOf(digits);
  const face = cardFaceOf({ brand, issuer });
  const cvvLength = cvvLengthOf(brand);

  // The card leaves memory as soon as there is an answer; leaving the screen drops it too.
  useEffect(() => () => { setNumber(''); setCvv(''); }, []);
  useEffect(() => { if (phase.kind !== 'editing' && phase.kind !== 'processing') resultRef.current?.focus(); }, [phase.kind]);
  // Signed in: the saved cards, with the default one already chosen (unless the guest started typing a new card).
  useEffect(() => {
    if (isChecking) return undefined;
    if (guest === undefined) { setSavedCards([]); setChoice(NEW_CARD); setIsCardsReady(true); return undefined; }
    let isActive = true;
    publicApi.fetchSavedCards('asaas').then(async (cards) => {
      if (!isActive) return;
      const others = cards.length === 0 ? await publicApi.fetchSavedCards('stripe').catch(() => []) : [];
      if (!isActive) return;
      setSavedCards(cards);
      setHasMovedCards(others.length > 0);
      const preselected = preselectedCardOf(cards);
      if (preselected !== undefined && !hasTypedRef.current) setChoice(preselected.id);
    }).catch(() => undefined).finally(() => { if (isActive) setIsCardsReady(true); });
    return () => { isActive = false; };
  }, [guest, isChecking]);

  // The postal code fills the street, the district, the city and the state (shown right under it, so the guest sees which address is being used).
  const postalDigits = digitsOf(postalCode);
  useEffect(() => {
    if (postalDigits.length !== 8) { setPlace(undefined); return undefined; }
    let isActive = true;
    void publicApi.lookupPostalCode(postalDigits).then((result) => { if (isActive) setPlace(result.status === 'found' ? result : result.status === 'not-found' ? 'not-found' : undefined); }).catch(() => undefined);
    return () => { isActive = false; };
  }, [postalDigits]);

  // The button says what is being paid: "Pagar em 5x de R$ 420,00 sem juros" or "Pagar R$ 2.100,00 à vista" (only when there is a choice of installments), following the selector.
  const chosenInstallment = installmentOptions.find((option) => option.count === installmentCount);
  const hasInstallmentChoice = installmentOptions.length >= 2 && chosenInstallment !== undefined;
  const payAmount = formatCurrencyCents(amountCents);
  // The card's last digits stay off the button (they made it wrap on a phone): a small line under it says which card is charged.
  const submitLabel = !hasInstallmentChoice ? t('payment.card.submit', { amount: payAmount })
    : chosenInstallment.count === 1 ? t('payment.card.submitCash', { amount: payAmount }) : t('payment.card.submitInstallments', { count: chosenInstallment.count, amount: formatCurrencyCents(chosenInstallment.installmentCents) });

  function validate(): Partial<Record<Field, string>> {
    const found: Partial<Record<Field, string>> = {};
    if (digits.length < 13 || !isLuhnValid(digits)) found.number = t('payment.card.invalidNumber');
    if (holderName.trim().length < 2) found.holderName = t('payment.card.invalidName');
    if (!isExpiryValid(expiry)) found.expiry = t('payment.card.invalidExpiry');
    if (digitsOf(cvv).length !== cvvLength) found.cvv = t('payment.card.invalidCvv');
    if (!isValidBrazilianDocument(normalizeBrazilianDocument(document))) found.document = t('payment.card.invalidDocument');
    if (digitsOf(postalCode).length !== 8) found.postalCode = t('payment.card.invalidPostalCode');
    if (addressNumber.trim() === '') found.addressNumber = t('payment.card.invalidAddressNumber');
    if (isEmailAsked && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.email = t('payment.card.invalidEmail');
    return found;
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (phase.kind === 'processing') return;
    if (chosenCard !== undefined) { await paySaved(chosenCard); return; }
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const [month = '', year = ''] = expiry.split('/');
    const body: AsaasCardPaymentBody = {
      purpose, installments: installmentCount, card: { holderName: holderName.trim(), number: digits, expiryMonth: month, expiryYear: year, cvv: digitsOf(cvv) },
      document: normalizeBrazilianDocument(document), postalCode: digitsOf(postalCode), addressNumber: addressNumber.trim(), ...(isEmailAsked ? { email: email.trim() } : {}),
      ...(guest !== undefined && isSaveAsked ? { saveCard: true } : {}),
    };
    const captchaToken = readCaptchaToken();
    const typed: AsaasCardPaymentBody = captchaToken === undefined ? body : { ...body, captchaToken };
    setPhase({ kind: 'processing' });
    try {
      const result = payer.mode === 'token' ? await publicApi.payAsaasCardWithToken(payer.code, { ...typed, token: payer.token }) : await publicApi.payAsaasCardAsGuest(payer.code, typed);
      setNumber(''); setCvv('');
      settle(result);
    } catch (failure) {
      spendCaptchaToken();
      setCvv('');
      if (failure instanceof ApiError && failure.fieldErrors['email'] !== undefined) {
        setIsEmailAsked(true);
        setErrors({ email: failure.fieldErrors['email'] });
        setPhase({ kind: 'editing' });
        return;
      }
      const fieldErrors = failure instanceof ApiError ? Object.fromEntries(Object.entries(failure.fieldErrors).flatMap(([key, message]) => (SERVER_FIELD[key] ? [[SERVER_FIELD[key], message]] : []))) : {};
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
        setPhase({ kind: 'editing' });
        return;
      }
      setPhase({ kind: 'refused', message: describeError(failure) });
    }
  }

  function settle(result: AsaasCardPaymentResult): void {
    const isCardSaved = result.savedCard !== undefined && result.savedCard !== null;
    setPhase(result.outcome === 'approved' ? { kind: 'approved', isCardSaved } : { kind: 'analysis', isCardSaved });
    onPaid?.();
  }

  // A saved card needs nothing typed: only the token the server keeps, chosen by its id.
  async function paySaved(card: SavedCard): Promise<void> {
    setPhase({ kind: 'processing' });
    try {
      const body = { purpose, savedCardId: card.id, installments: installmentCount };
      settle(payer.mode === 'token' ? await publicApi.payAsaasSavedCardWithToken(payer.code, { ...body, token: payer.token }) : await publicApi.payAsaasSavedCardAsGuest(payer.code, body));
    } catch (failure) {
      setPhase({ kind: 'refused', message: describeError(failure) });
    }
  }

  function choose(next: string): void {
    setChoice(next);
    setErrors({});
    if (next !== NEW_CARD) setIsBackShown(false);
  }

  function retry(isOtherCard: boolean): void {
    if (isOtherCard && chosenCard !== undefined) { choose(NEW_CARD); setPhase({ kind: 'editing' }); return; }
    if (isOtherCard) { setNumber(''); setHolderName(''); setExpiry(''); }
    setCvv('');
    setErrors({});
    setPhase({ kind: 'editing' });
  }

  if (phase.kind === 'approved' || phase.kind === 'analysis') {
    return (
      <div ref={resultRef} tabIndex={-1} className="card-pay-result is-approved" role="status">
        <svg className="card-pay-check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" fill="none" /><path d="M14 27l8 8 16-17" fill="none" /></svg>
        <strong>{t(phase.kind === 'approved' ? 'payment.card.approvedTitle' : 'payment.card.analysisTitle')}</strong>
        <p>{t(phase.kind === 'approved' ? 'payment.card.approvedText' : 'payment.card.analysisText')}</p>
        {phase.isCardSaved ? <p className="card-pay-saved-note"><Icon name="lock" /><span>{t('payment.card.savedNow')}</span></p> : null}
      </div>
    );
  }

  const fieldProps = (field: Field) => ({
    id: `${formId}-${field}`,
    'aria-invalid': errors[field] === undefined ? undefined : true,
    'aria-describedby': errors[field] === undefined ? undefined : `${formId}-${field}-error`,
  });
  const errorOf = (field: Field): ReactNode => (errors[field] === undefined ? null : <span id={`${formId}-${field}-error`} className="field-error">{errors[field]}</span>);
  const isBusy = phase.kind === 'processing';

  return (
    <section className="card-pay" aria-labelledby={`${formId}-title`}>
      <h4 id={`${formId}-title`} className="card-pay-title"><Icon name="credit-card" /><span>{t('payment.card.title')}</span></h4>
      {hasMovedCards && savedCards.length === 0 ? <p className="portal-note" role="status"><Icon name="lock" /><span>{t('payment.card.cardsMoved')}</span></p> : null}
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
      {chosenCard === undefined ? <CardVisual digits={digits} brand={brand} issuerName={issuer?.name} holderName={holderName} expiry={expiry} cvvLength={cvv.length} isBackShown={isBackShown} colors={face.colors} ink={face.ink} /> : null}
      {phase.kind === 'refused' ? (
        <div ref={resultRef} tabIndex={-1} className="card-pay-result is-refused" role="alert">
          <Icon name="x-circle" />
          <div>
            <strong>{t('payment.card.refusedTitle')}</strong>
            <p>{phase.message}</p>
            <div className="card-pay-retry">
              <button type="button" className="btn btn-primary" onClick={() => retry(false)}><Icon name="refresh" /><span>{t('payment.card.retry')}</span></button>
              <button type="button" className="btn btn-ghost" onClick={() => retry(true)}><Icon name="credit-card" /><span>{t('payment.card.otherCard')}</span></button>
            </div>
          </div>
        </div>
      ) : !isCardsReady ? (
        <div className="card-pay-skeleton" role="status" aria-busy="true" aria-label={t('payment.card.loading')}>
          <span className="skeleton-line" /><span className="skeleton-line" /><span className="skeleton-line is-short" /><span className="skeleton-line" /><span className="skeleton-line is-button" />
        </div>
      ) : (
        <form className="card-pay-form" noValidate onSubmit={(event) => { void submit(event); }} aria-busy={isBusy}>
          {chosenCard !== undefined ? null : (<>
          <div className="form-field card-pay-wide">
            <label htmlFor={`${formId}-number`}>{t('payment.card.number')}{brand === undefined ? null : <em className="card-pay-brand">{issuer === undefined ? CARD_BRAND_LABEL[brand] : `${issuer.name} · ${CARD_BRAND_LABEL[brand]}`}</em>}</label>
            <input {...fieldProps('number')} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" value={formatCardNumber(digits, brand)} disabled={isBusy}
              onChange={(event) => { hasTypedRef.current = true; setNumber(digitsOf(event.target.value).slice(0, maxDigitsOf(detectCardBrand(digitsOf(event.target.value))))); }} onFocus={() => setIsBackShown(false)} />
            {errorOf('number')}
          </div>
          <div className="form-field card-pay-wide">
            <label htmlFor={`${formId}-holderName`}>{t('payment.card.name')}</label>
            <input {...fieldProps('holderName')} autoComplete="cc-name" autoCapitalize="characters" value={holderName} disabled={isBusy} maxLength={100}
              onChange={(event) => setHolderName(event.target.value.toUpperCase())} onFocus={() => setIsBackShown(false)} />
            {errorOf('holderName')}
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-expiry`}>{t('payment.card.expiry')}</label>
            <input {...fieldProps('expiry')} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/AA" value={expiry} disabled={isBusy}
              onChange={(event) => setExpiry(formatExpiry(event.target.value))} onFocus={() => setIsBackShown(false)} />
            {errorOf('expiry')}
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-cvv`}>{t('payment.card.cvv')}</label>
            <input {...fieldProps('cvv')} inputMode="numeric" autoComplete="cc-csc" type="password" placeholder={'•'.repeat(cvvLength)} value={cvv} disabled={isBusy}
              onChange={(event) => setCvv(digitsOf(event.target.value).slice(0, cvvLength))} onFocus={() => setIsBackShown(true)} onBlur={() => setIsBackShown(false)} />
            {errorOf('cvv')}
          </div>
          <p className="card-pay-subtitle card-pay-wide">{t('payment.card.holderTitle')}</p>
          <div className="form-field card-pay-wide">
            <label htmlFor={`${formId}-document`}>{t('payment.card.document')}</label>
            <input {...fieldProps('document')} inputMode="numeric" value={document} disabled={isBusy} maxLength={18}
              onChange={(event) => setDocument(formatBrazilianDocument(normalizeBrazilianDocument(event.target.value).slice(0, 14)))} />
            {errorOf('document')}
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-postalCode`}>{t('payment.card.postalCode')}</label>
            <input {...fieldProps('postalCode')} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={postalCode} disabled={isBusy} onChange={(event) => setPostalCode(formatPostalCode(event.target.value))} />
            {errorOf('postalCode')}
          </div>
          {place === undefined ? null : (
            <p className="card-pay-place card-pay-wide" role="status">{place === 'not-found' ? t('payment.card.postalCodeNotFound') : t('payment.card.postalCodeFound', { street: place.street, district: place.district, city: place.city, state: place.state })}</p>
          )}
          <div className="form-field">
            <label htmlFor={`${formId}-addressNumber`}>{t('payment.card.addressNumber')}</label>
            <input {...fieldProps('addressNumber')} value={addressNumber} disabled={isBusy} maxLength={10} onChange={(event) => setAddressNumber(event.target.value)} />
            {errorOf('addressNumber')}
          </div>
          <p className="field-hint card-pay-wide">{t('payment.card.addressWrongHint')} {t('payment.card.noNumberHint')} {t('payment.card.noPostalCodeHint')}</p>
          {isEmailAsked ? (
            <div className="form-field card-pay-wide">
              <label htmlFor={`${formId}-email`}>{t('payment.card.email')}</label>
              <input {...fieldProps('email')} type="email" autoComplete="email" value={email} disabled={isBusy} maxLength={200} onChange={(event) => setEmail(event.target.value)} />
              {errorOf('email')}
            </div>
          ) : null}
          {guest === undefined ? null : (
            <label className="card-pay-save card-pay-wide">
              <input type="checkbox" checked={isSaveAsked} disabled={isBusy} onChange={(event) => setIsSaveAsked(event.target.checked)} />
              <span><strong>{t('payment.card.saveCard')}</strong><small>{t('payment.card.saveCardHint')}</small></span>
            </label>
          )}
          </>)}
          {installmentOptions.length < 2 ? null : (
            <div className="form-field card-pay-wide">
              <SelectMenu id={`${formId}-installments`} label={t('payment.card.installments')} value={String(installmentCount)} onChange={(next) => setInstallments(Number(next))}
                options={installmentOptions.map((option) => ({ id: String(option.count), label: option.count === 1 ? t('payment.card.installmentOne', { amount: formatCurrencyCents(option.totalCents) }) : t('payment.card.installmentMany', { count: option.count, amount: formatCurrencyCents(option.installmentCents) }) }))} />
              <small>{t('payment.card.installmentsHint')}</small>
            </div>
          )}
          <CaptchaField />
          <button type="submit" className="btn btn-primary card-pay-submit card-pay-wide" disabled={isBusy}>
            {isBusy ? <span className="card-pay-spinner" aria-hidden="true" /> : <Icon name="lock" />}
            <span>{isBusy ? t('payment.card.processing') : submitLabel}</span>
          </button>
          {chosenCard === undefined ? <p className="card-pay-secure card-pay-wide"><Icon name="shield" /><span>{t('payment.card.secure')}</span></p> : <p className="card-pay-secure card-pay-wide"><Icon name="shield" /><span>{t('payment.card.chargedTo', { last4: chosenCard.last4 })}</span></p>}
        </form>
      )}
    </section>
  );
}
