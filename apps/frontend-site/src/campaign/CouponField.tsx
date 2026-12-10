// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { useGuest } from '../context/GuestContext';
import { useCampaign } from './CampaignContext';
import { useLaunchEligibility } from './useLaunchEligibility';
import { LaunchDiscountOption, type LaunchContact } from './LaunchDiscountOption';

type CouponFieldProps = {
  readonly id: string;
  readonly value: string;
  readonly onChange: (code: string) => void;
  // The percent once the code was checked on the server; undefined when it is empty, being edited or refused.
  readonly onResolved: (discountPercent: number | undefined) => void;
  // The form's own contact fields: with them, the open campaign can be applied right here as an option.
  readonly contact: LaunchContact;
  // Without a price on screen the automatic discount cannot be called applied: the team takes it into the value it confirms.
  readonly isPriceShown: boolean;
  // A refusal the server anchored on the coupon (e.g. already used by this person): the code is then not applied, whatever the check said.
  readonly error?: string | undefined;
};

type Check = { readonly status: 'idle' } | { readonly status: 'checking' } | { readonly status: 'valid'; readonly percent: number } | { readonly status: 'invalid'; readonly message: string };

// Optional coupon of the open campaign: checked here for the guest's comfort, and again on the server when the request is sent.
export function CouponField({ id, value, onChange, onResolved, contact, isPriceShown, error }: CouponFieldProps): ReactNode {
  const campaign = useCampaign();
  const [check, setCheck] = useState<Check>({ status: 'idle' });
  const [isFromOption, setIsFromOption] = useState(false);
  const { guest } = useGuest();
  const challengeRef = useRef<HTMLDivElement>(null);
  // The launch offer is only shown once we know this person has not used it yet (asked after typing a phone or e-mail, or at once when signed in).
  const eligibility = useLaunchEligibility({ campaign, identity: { phone: contact.phone, email: contact.email }, isSignedIn: guest !== undefined, challengeRef });
  // Cleared from outside (the remove button of the booking summary): the check of the old code no longer holds.
  useEffect(() => {
    if (value !== '') return;
    setCheck({ status: 'idle' });
    setIsFromOption(false);
  }, [value]);
  if (campaign === undefined) return null;

  function handleChange(raw: string): void {
    onChange(raw.toUpperCase().replace(/\s+/g, ''));
    setIsFromOption(false);
    setCheck({ status: 'idle' });
    onResolved(undefined);
  }

  async function handleApply(): Promise<void> {
    if (value === '') return;
    setCheck({ status: 'checking' });
    try {
      const found = await publicApi.validateCoupon(value);
      setCheck({ status: 'valid', percent: found.discountPercent });
      onResolved(found.discountPercent);
    } catch (error: unknown) {
      setCheck({ status: 'invalid', message: describeError(error) });
      onResolved(undefined);
    }
  }

  function handleGranted(code: string, percent: number): void {
    onChange(code);
    setIsFromOption(true);
    setCheck({ status: 'valid', percent });
    onResolved(percent);
  }

  function handleRemove(): void {
    handleChange('');
  }

  // The quote (or the send) refused a code the check had accepted: it is not applied, and the booking goes ahead at the full price.
  const isRefused = error !== undefined && check.status === 'valid';
  // A typed code wins: the option is only offered while the field is empty (or holds the code the option itself brought).
  const canOffer = campaign.capturesLeads && (value === '' || isFromOption) && (eligibility === 'eligible' || isFromOption);
  const isChecking = campaign.capturesLeads && value === '' && eligibility === 'checking';
  return (
    <>
    <PortalField id={id} label={t('campaign.coupon.label')} icon="sparkles" hint={t('campaign.coupon.optional')} error={check.status === 'invalid' ? check.message : error}>
      <div className="coupon-field">
        <div className="coupon-field-row">
          <input id={id} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} value={value} aria-invalid={check.status === 'invalid'} aria-describedby={`${id}Error`}
            onChange={(event) => handleChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void handleApply(); } }} />
          <button type="button" className="btn btn-ghost" disabled={value === '' || check.status === 'checking'} aria-busy={check.status === 'checking'} onClick={() => void handleApply()}>{check.status === 'checking' ? t('campaign.coupon.checking') : t('campaign.coupon.apply')}</button>
          {value === '' ? null : (
            <button type="button" className="btn btn-ghost coupon-field-remove" aria-label={t('campaign.coupon.remove')} title={t('campaign.coupon.remove')} onClick={handleRemove}><Icon name="x" /></button>
          )}
        </div>
        {check.status === 'valid' && !isRefused && <p className="coupon-field-status is-valid" role="status">{t('campaign.coupon.applied', { percent: check.percent })}</p>}
        {isRefused && <p className="coupon-field-status" role="status">{t('campaign.coupon.notApplied')}</p>}
      </div>
    </PortalField>
    <div ref={challengeRef} className="launch-challenge" />
    {isChecking && <div className="launch-option-skeleton" role="status" aria-busy="true" aria-label={t('campaign.coupon.launchChecking')}><span className="skeleton-line" /></div>}
    {canOffer && <LaunchDiscountOption campaign={campaign} contact={contact} isApplied={isFromOption && check.status === 'valid'} onGranted={handleGranted} onRemove={handleRemove} />}
    {!campaign.capturesLeads && campaign.isAutomatic && value === '' && (
      <p className="portal-note" role="status"><Icon name="check-circle" /><span>{t(isPriceShown ? 'campaign.coupon.launchAutomatic' : 'campaign.coupon.launchAutomaticByTeam', { percent: campaign.discountPercent })}</span></p>
    )}
    </>
  );
}
