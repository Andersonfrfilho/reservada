// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { CaptchaField } from '../../captcha/CaptchaField';
import { readCaptchaToken, spendCaptchaToken } from '../../captcha/captchaToken';
import { describeError } from '../../api/ApiError';
import { publicApi, type BillingProfile, type BoletoPayer } from '../../api/publicApi';
import type { GuestPayment } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { BillingFields } from './BillingFields';
import { addressOfDraft, billingProblemsOf, digitsOf, draftFromAddress, EMPTY_BILLING_DRAFT, type BillingDraft, type BillingProblems } from './billingDraft';

type BoletoCpfFormProps = { readonly code: string; readonly onIssued: (payment: GuestPayment) => void };

// The boleto needs the payer's CPF and address. When the guest kept them on the account (Minha conta > Endereço e CPF de cobrança) the form comes filled and one click issues the boleto;
// the payer may be someone else (type another CPF/address: used for this boleto only), and the guest can ask to keep what they type (the account's own CPF only).
export function BoletoCpfForm({ code, onIssued }: BoletoCpfFormProps): ReactNode {
  const [profile, setProfile] = useState<BillingProfile | undefined>(undefined);
  const [payer, setPayer] = useState<BoletoPayer>({ kind: 'person' });
  const [isEditing, setIsEditing] = useState(false);
  const [isOtherPayer, setIsOtherPayer] = useState(false);
  const [wantsToKeep, setWantsToKeep] = useState(true);
  const [draft, setDraft] = useState<BillingDraft>(EMPTY_BILLING_DRAFT);
  const [errors, setErrors] = useState<BillingProblems>({});
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    let isActive = true;
    // A reservation in a company's name brings the company's CNPJ and address from the order; a failed read just means the guest's own data is used.
    Promise.all([publicApi.fetchBillingProfile(), publicApi.fetchBoletoPayer(code).catch((): BoletoPayer => ({ kind: 'person' }))]).then(([loaded, found]) => {
      if (!isActive) return;
      setProfile(loaded);
      setPayer(found);
      if (found.kind === 'company') {
        setDraft(draftFromAddress(found.address));
        setIsEditing(found.address === null);
        return;
      }
      setDraft(draftFromAddress(loaded.address));
      // A kept CPF with no kept address: just ask for the address; a kept address with no CPF: ask for the CPF too.
      setIsEditing(!(loaded.hasCpf && loaded.address !== null));
    }).catch(() => { if (isActive) { setProfile({ hasCpf: false, cpfMasked: null, address: null, consentedAt: null }); setIsEditing(true); } });
    return () => { isActive = false; };
  }, [code]);

  const hasKeptCpf = profile?.hasCpf === true;
  const isCompany = payer.kind === 'company' && !isOtherPayer;
  // The company's CNPJ comes from the order; otherwise the CPF is asked unless the guest's own is kept.
  const isAskingCpf = isOtherPayer || (payer.kind !== 'company' && !hasKeptCpf);
  const canChangePayer = !isOtherPayer && (hasKeptCpf || payer.kind === 'company');
  const isKeepingOffered = !isOtherPayer && payer.kind !== 'company';

  function chooseOtherPayer(): void {
    setIsOtherPayer(true);
    setWantsToKeep(false);
    setDraft(EMPTY_BILLING_DRAFT);
    setErrors({});
    setIsEditing(true);
  }

  async function issue(body: { readonly cpf?: string; readonly address?: ReturnType<typeof addressOfDraft>; readonly saveProfile?: boolean }): Promise<void> {
    setIsSending(true);
    setFailure(undefined);
    const captchaToken = readCaptchaToken();
    try {
      onIssued(await publicApi.issueReservationBoleto(code, { ...(captchaToken === undefined ? {} : { captchaToken }), ...body }));
    } catch (error: unknown) {
      setFailure(describeError(error));
    } finally {
      spendCaptchaToken();
      setIsSending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problems = billingProblemsOf(draft, { isCpfRequired: isAskingCpf, allowsCnpj: true });
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    await issue({ ...(isAskingCpf ? { cpf: digitsOf(draft.cpf) } : {}), address: addressOfDraft(draft), ...(isKeepingOffered && wantsToKeep ? { saveProfile: true } : {}) });
  }

  if (profile === undefined) return <p className="portal-note" role="status"><Icon name="barcode" /><span>{t('payment.boleto.lookingUp')}</span></p>;

  const keptAddress = payer.kind === 'company' ? payer.address : profile.address;
  if (!isEditing && keptAddress !== null) {
    const kept = keptAddress;
    return (
      <div className="boleto-cpf-form">
        <p className="portal-note"><Icon name="barcode" /><span>{payer.kind === 'company'
          ? t(payer.legalName === null ? 'payment.boleto.companyIntroNoName' : 'payment.boleto.companyIntro', { name: payer.legalName ?? '', cnpj: payer.cnpjMasked })
          : t('payment.boleto.savedIntro', { cpf: profile.cpfMasked ?? '' })}</span></p>
        <p className="stay-line"><Icon name="map-pin" /><span>{t('payment.boleto.savedAddress', { street: kept.street, number: kept.number, city: kept.city, state: kept.state, postalCode: kept.postalCode })}</span></p>
        <CaptchaField />
        {failure === undefined ? null : <p className="card-pay-error" role="alert">{failure}</p>}
        <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void issue({})}>
          <Icon name="barcode" /><span>{t(isSending ? 'reservation.common.sending' : 'payment.boleto.issue')}</span>
        </button>
        <button type="button" className="btn btn-ghost" disabled={isSending} onClick={() => (payer.kind === 'company' ? chooseOtherPayer() : setIsEditing(true))}><span>{t('payment.boleto.useOther')}</span></button>
      </div>
    );
  }

  return (
    <form className="boleto-cpf-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
      <p className="portal-note"><Icon name="barcode" /><span>{t(isCompany ? 'payment.boleto.companyNeedsAddress' : 'payment.boleto.askPayer')}</span></p>
      <BillingFields idPrefix={`boleto-${code}`} draft={draft} setDraft={setDraft} errors={errors} setErrors={setErrors} disabled={isSending} hasCpf={isAskingCpf} allowsCnpj />
      {isAskingCpf && isKeepingOffered && <small className="field-hint">{t('payment.boleto.cpfAutoKeep')}</small>}
      {canChangePayer && <button type="button" className="btn btn-ghost" disabled={isSending} onClick={chooseOtherPayer}><span>{t('payment.boleto.otherCpf')}</span></button>}
      {isKeepingOffered && <div className="form-field consent-field">
        <label htmlFor={`boleto-keep-${code}`}>
          <input id={`boleto-keep-${code}`} type="checkbox" checked={wantsToKeep} disabled={isSending} onChange={(event) => setWantsToKeep(event.target.checked)} />
          <span>{t('payment.boleto.keep')}</span>
        </label>
        <small className="field-hint">{t('payment.boleto.keepHint')}</small>
      </div>}
      <CaptchaField />
      {failure === undefined ? null : <p className="card-pay-error" role="alert">{failure}</p>}
      <button type="submit" className="btn btn-primary" aria-busy={isSending} disabled={isSending}>
        <Icon name="barcode" /><span>{t(isSending ? 'reservation.common.sending' : 'payment.boleto.issue')}</span>
      </button>
    </form>
  );
}
