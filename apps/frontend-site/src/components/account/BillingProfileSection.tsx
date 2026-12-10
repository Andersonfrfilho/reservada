// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi, type BillingProfile } from '../../api/publicApi';
import { t } from '../../i18n/messages';
import { BillingFields } from '../../showcase/components/BillingFields';
import { addressOfDraft, billingProblemsOf, digitsOf, draftFromAddress, EMPTY_BILLING_DRAFT, type BillingDraft, type BillingProblems } from '../../showcase/components/billingDraft';
import { Icon } from '../../showcase/components/Icon';
import { AccountSection } from './AccountSection';

type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };

// Minha conta > Perfil: the CPF and the billing address the guest chose to keep (sealed on the server; the CPF is never shown, only masked). They fill the boleto form;
// the guest can change the address, or erase both, at any time. The CPF must be the account's own: the server refuses any other.
export function BillingProfileSection(): ReactNode {
  const [profile, setProfile] = useState<BillingProfile | undefined>(undefined);
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);
  const [draft, setDraft] = useState<BillingDraft>(EMPTY_BILLING_DRAFT);
  const [errors, setErrors] = useState<BillingProblems>({});
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchBillingProfile().then((loaded) => { if (isActive) setProfile(loaded); })
      .catch((failure: unknown) => { if (isActive) setNotice({ kind: 'error', text: describeError(failure) }); });
    return () => { isActive = false; };
  }, []);

  function startEditing(): void {
    setDraft(draftFromAddress(profile?.address ?? null));
    setErrors({});
    setHasAgreed(profile?.consentedAt != null);
    setNotice(undefined);
    setIsEditing(true);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const isAskingCpf = profile?.hasCpf !== true;
    const problems = billingProblemsOf(draft, { isCpfRequired: isAskingCpf });
    if (!hasAgreed) problems.cpf = problems.cpf ?? t('account.billing.agreeRequired');
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setIsBusy(true);
    setNotice(undefined);
    try {
      setProfile(await publicApi.saveBillingProfile({ ...(isAskingCpf ? { cpf: digitsOf(draft.cpf) } : {}), address: addressOfDraft(draft) }));
      setIsEditing(false);
      setNotice({ kind: 'ok', text: t('account.billing.saved') });
    } catch (failure: unknown) {
      setNotice({ kind: 'error', text: describeError(failure) });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(): Promise<void> {
    setIsBusy(true);
    setNotice(undefined);
    try {
      setProfile(await publicApi.removeBillingProfile());
      setIsConfirmingRemoval(false);
      setIsEditing(false);
      setNotice({ kind: 'ok', text: t('account.billing.removed') });
    } catch (failure: unknown) {
      setNotice({ kind: 'error', text: describeError(failure) });
    } finally {
      setIsBusy(false);
    }
  }

  const address = profile?.address ?? null;
  const hasAnything = profile !== undefined && (profile.hasCpf || address !== null);
  return (
    <AccountSection icon="map-pin" title={t('account.billing.title')}>
      <p className="field-hint">{t('account.billing.intro')}</p>
      {profile === undefined ? null : !isEditing && (
        <>
          <p className="stay-line"><Icon name="lock" /><span>{profile.hasCpf ? t('account.billing.cpfKept', { cpf: profile.cpfMasked ?? '' }) : t('account.billing.cpfNone')}</span></p>
          <p className="stay-line"><Icon name="map-pin" /><span>{address === null ? t('account.billing.addressNone') : t('account.billing.addressLine', { street: address.street, number: address.number, city: address.city, state: address.state, postalCode: address.postalCode })}</span></p>
          <div className="saved-cards-actions">
            <button type="button" className="btn btn-primary" disabled={isBusy} onClick={startEditing}><span>{t(hasAnything ? 'account.billing.edit' : 'account.billing.add')}</span></button>
            {hasAnything && (isConfirmingRemoval ? (
              <>
                <span>{t('account.billing.confirmRemove')}</span>
                <button type="button" className="btn btn-primary" disabled={isBusy} onClick={() => void handleRemove()}><Icon name="check" /><span>{t('account.billing.confirm')}</span></button>
                <button type="button" className="btn btn-ghost" disabled={isBusy} onClick={() => setIsConfirmingRemoval(false)}><span>{t('account.billing.cancel')}</span></button>
              </>
            ) : <button type="button" className="btn btn-ghost" disabled={isBusy} onClick={() => setIsConfirmingRemoval(true)}><span>{t('account.billing.remove')}</span></button>)}
          </div>
        </>
      )}
      {isEditing && (
        <form noValidate onSubmit={(event) => void handleSave(event)}>
          {profile?.hasCpf !== true && <p className="field-hint">{t('account.billing.cpfOnce')}</p>}
          <BillingFields idPrefix="billing-profile" draft={draft} setDraft={setDraft} errors={errors} setErrors={setErrors} disabled={isBusy} hasCpf={profile?.hasCpf !== true} />
          <div className="form-field consent-field">
            <label htmlFor="billing-profile-agree">
              <input id="billing-profile-agree" type="checkbox" checked={hasAgreed} disabled={isBusy} onChange={(event) => setHasAgreed(event.target.checked)} />
              <span>{t('account.billing.agree')}</span>
            </label>
            <small className="field-hint">{t('account.billing.agreeHint')}</small>
          </div>
          <div className="saved-cards-actions">
            <button type="submit" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy}><span>{t('account.billing.save')}</span></button>
            <button type="button" className="btn btn-ghost" disabled={isBusy} onClick={() => setIsEditing(false)}><span>{t('account.billing.cancel')}</span></button>
          </div>
        </form>
      )}
      {notice === undefined ? null : <p className={notice.kind === 'ok' ? 'empty-note is-success' : 'empty-note'} role={notice.kind === 'ok' ? 'status' : 'alert'}><Icon name={notice.kind === 'ok' ? 'check-circle' : 'x-circle'} />{notice.text}</p>}
    </AccountSection>
  );
}
