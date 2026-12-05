// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { ApiError, describeError } from '../../api/ApiError';
import { publicApi, type CardPaymentBody } from '../../api/publicApi';
import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { formatBrazilianDocument, isValidBrazilianDocument, normalizeBrazilianDocument } from '../../lib/brazilianDocuments';
import { CARD_BRAND_LABEL, cvvLengthOf, detectCardBrand, formatCardNumber, formatExpiry, isExpiryValid, isLuhnValid, maxDigitsOf } from '../../lib/cardBrand';
import { cardFaceOf, issuerOf } from '../../lib/cardIssuer';
import { CardVisual } from './CardVisual';
import { Icon } from './Icon';

// Who may pay: right after the hold (the status token) or the signed-in guest in "Minha conta".
export type CardPayer = { readonly mode: 'token'; readonly code: string; readonly token: string } | { readonly mode: 'guest'; readonly code: string };

type CardPaymentFormProps = { readonly payer: CardPayer; readonly amountCents: number; readonly purpose: string };
type Phase = { readonly kind: 'editing' } | { readonly kind: 'processing' } | { readonly kind: 'approved' } | { readonly kind: 'analysis' } | { readonly kind: 'refused'; readonly message: string };
type Field = 'number' | 'holderName' | 'expiry' | 'cvv' | 'document' | 'postalCode' | 'addressNumber' | 'email';

const digitsOf = (value: string): string => value.replace(/\D/g, '');
const formatPostalCode = (value: string): string => {
  const digits = digitsOf(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};
// The server's field names back to this form's inputs.
const SERVER_FIELD: Readonly<Record<string, Field>> = { 'card.number': 'number', 'card.holderName': 'holderName', 'card.expiryMonth': 'expiry', 'card.expiryYear': 'expiry', 'card.cvv': 'cvv', document: 'document', postalCode: 'postalCode', addressNumber: 'addressNumber', email: 'email' };

// The card typed on the site and paid there: an animated card that fills in as the guest types (network, bank colours, flips for the code),
// then the network's answer on this same screen. The card exists only in this component's state and the one request; it is cleared after an answer.
export function CardPaymentForm({ payer, amountCents, purpose }: CardPaymentFormProps): ReactNode {
  const formId = useId();
  const [number, setNumber] = useState('');
  const [holderName, setHolderName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [document, setDocument] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [email, setEmail] = useState('');
  const [isEmailAsked, setIsEmailAsked] = useState(false);
  const [isBackShown, setIsBackShown] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [phase, setPhase] = useState<Phase>({ kind: 'editing' });
  const resultRef = useRef<HTMLDivElement>(null);

  const digits = digitsOf(number);
  const brand = detectCardBrand(digits);
  const issuer = issuerOf(digits);
  const face = cardFaceOf({ brand, issuer });
  const cvvLength = cvvLengthOf(brand);

  // The card leaves memory as soon as there is an answer; leaving the screen drops it too.
  useEffect(() => () => { setNumber(''); setCvv(''); }, []);
  useEffect(() => { if (phase.kind !== 'editing' && phase.kind !== 'processing') resultRef.current?.focus(); }, [phase.kind]);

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
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const [month = '', year = ''] = expiry.split('/');
    const body: CardPaymentBody = {
      purpose, card: { holderName: holderName.trim(), number: digits, expiryMonth: month, expiryYear: year, cvv: digitsOf(cvv) },
      document: normalizeBrazilianDocument(document), postalCode: digitsOf(postalCode), addressNumber: addressNumber.trim(), ...(isEmailAsked ? { email: email.trim() } : {}),
    };
    setPhase({ kind: 'processing' });
    try {
      const result = payer.mode === 'token' ? await publicApi.payCardWithToken(payer.code, { ...body, token: payer.token }) : await publicApi.payCardAsGuest(payer.code, body);
      setNumber(''); setCvv('');
      setPhase({ kind: result.outcome === 'approved' ? 'approved' : 'analysis' });
    } catch (failure) {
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

  function retry(isOtherCard: boolean): void {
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
      <CardVisual digits={digits} brand={brand} issuerName={issuer?.name} holderName={holderName} expiry={expiry} cvvLength={cvv.length} isBackShown={isBackShown} colors={face.colors} ink={face.ink} />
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
      ) : (
        <form className="card-pay-form" noValidate onSubmit={(event) => { void submit(event); }} aria-busy={isBusy}>
          <div className="form-field card-pay-wide">
            <label htmlFor={`${formId}-number`}>{t('payment.card.number')}{brand === undefined ? null : <em className="card-pay-brand">{issuer === undefined ? CARD_BRAND_LABEL[brand] : `${issuer.name} · ${CARD_BRAND_LABEL[brand]}`}</em>}</label>
            <input {...fieldProps('number')} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" value={formatCardNumber(digits, brand)} disabled={isBusy}
              onChange={(event) => setNumber(digitsOf(event.target.value).slice(0, maxDigitsOf(detectCardBrand(digitsOf(event.target.value)))))} onFocus={() => setIsBackShown(false)} />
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
          <div className="form-field">
            <label htmlFor={`${formId}-addressNumber`}>{t('payment.card.addressNumber')}</label>
            <input {...fieldProps('addressNumber')} value={addressNumber} disabled={isBusy} maxLength={10} onChange={(event) => setAddressNumber(event.target.value)} />
            {errorOf('addressNumber')}
          </div>
          {isEmailAsked ? (
            <div className="form-field card-pay-wide">
              <label htmlFor={`${formId}-email`}>{t('payment.card.email')}</label>
              <input {...fieldProps('email')} type="email" autoComplete="email" value={email} disabled={isBusy} maxLength={200} onChange={(event) => setEmail(event.target.value)} />
              {errorOf('email')}
            </div>
          ) : null}
          <button type="submit" className="btn btn-primary card-pay-submit card-pay-wide" disabled={isBusy}>
            {isBusy ? <span className="card-pay-spinner" aria-hidden="true" /> : <Icon name="lock" />}
            <span>{isBusy ? t('payment.card.processing') : t('payment.card.submit', { amount: formatCurrencyCents(amountCents) })}</span>
          </button>
          <p className="card-pay-secure card-pay-wide"><Icon name="shield" /><span>{t('payment.card.secure')}</span></p>
        </form>
      )}
    </section>
  );
}
