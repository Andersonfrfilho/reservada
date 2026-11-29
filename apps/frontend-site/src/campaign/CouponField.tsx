// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { t } from '../i18n/messages';
import { PortalField } from '../showcase/components/PortalField';
import { useCampaign } from './CampaignContext';

type CouponFieldProps = {
  readonly id: string;
  readonly value: string;
  readonly onChange: (code: string) => void;
  // The percent once the code was checked on the server; undefined when it is empty, being edited or refused.
  readonly onResolved: (discountPercent: number | undefined) => void;
};

type Check = { readonly status: 'idle' } | { readonly status: 'checking' } | { readonly status: 'valid'; readonly percent: number } | { readonly status: 'invalid'; readonly message: string };

// Optional coupon of the open campaign: checked here for the guest's comfort, and again on the server when the request is sent.
export function CouponField({ id, value, onChange, onResolved }: CouponFieldProps): ReactNode {
  const campaign = useCampaign();
  const [check, setCheck] = useState<Check>({ status: 'idle' });
  if (campaign === undefined) return null;

  function handleChange(raw: string): void {
    onChange(raw.toUpperCase().replace(/\s+/g, ''));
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

  return (
    <PortalField id={id} label={t('campaign.coupon.label')} icon="sparkles" hint={t('campaign.coupon.optional')} error={check.status === 'invalid' ? check.message : undefined}>
      <div className="coupon-field">
        <div className="coupon-field-row">
          <input id={id} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} value={value} aria-invalid={check.status === 'invalid'} aria-describedby={`${id}Error`}
            onChange={(event) => handleChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void handleApply(); } }} />
          <button type="button" className="btn btn-ghost" disabled={value === '' || check.status === 'checking'} aria-busy={check.status === 'checking'} onClick={() => void handleApply()}>{check.status === 'checking' ? t('campaign.coupon.checking') : t('campaign.coupon.apply')}</button>
        </div>
        {check.status === 'valid' && <p className="coupon-field-status is-valid" role="status">{t('campaign.coupon.applied', { percent: check.percent })}</p>}
      </div>
    </PortalField>
  );
}
