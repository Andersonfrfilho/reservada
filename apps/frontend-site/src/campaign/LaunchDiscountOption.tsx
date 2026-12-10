// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { PublicCampaign } from '../api/types';
import { validateCouponLead } from '../lib/couponLeadValidation';
import { trackCouponRequest } from '../lib/tracking';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { findLaunchMissing, type LaunchMissingFields } from './launchMissing';
import { PrivacyPolicyNote } from '../legal/PrivacyPolicyNote';

// The visitor's contact as the booking form already has it, and where to send the focus when one of them is missing.
export type LaunchContact = {
  readonly name: string; readonly phone: string; readonly email: string; readonly phoneFieldId: string; readonly emailFieldId: string;
  // Marks the form's own field: the e-mail reads "optional" there, so without this the visitor sees no reason the discount was refused.
  readonly onMissing?: (missing: LaunchMissingFields) => void;
};

type LaunchDiscountOptionProps = {
  readonly campaign: PublicCampaign;
  readonly contact: LaunchContact;
  readonly isApplied: boolean;
  // The code the contact request returned; the form then checks and applies it like a typed one.
  readonly onGranted: (couponCode: string, discountPercent: number) => void;
  readonly onRemove: () => void;
};

// "Apply the launch discount" inside the booking form: reuses the form's own contact fields and sends them as the campaign contact (same route as the campaign dialog).
export function LaunchDiscountOption({ campaign, contact, isApplied, onGranted, onRemove }: LaunchDiscountOptionProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [hasConsent, setHasConsent] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [isFailure, setIsFailure] = useState(false);
  const percent = campaign.discountPercent;

  if (isApplied) {
    return (
      <div className="launch-option is-applied">
        <p className="coupon-field-status is-valid" role="status"><Icon name="check-circle" /><span>{t('campaign.coupon.launchApplied', { percent })}</span></p>
        <button type="button" className="btn btn-ghost" onClick={onRemove}><Icon name="x" /><span>{t('campaign.coupon.launchRemove')}</span></button>
      </div>
    );
  }

  function fail(text: string): void {
    setMessage(text);
    setIsFailure(true);
  }

  async function handleApply(): Promise<void> {
    const leadValues = { name: contact.name, phone: contact.phone, email: contact.email, acceptsPrivacy: hasConsent };
    const missing = findLaunchMissing({ contact: leadValues, percent });
    if (missing !== undefined) {
      fail(missing.message);
      contact.onMissing?.(missing.fields);
      document.getElementById(missing.fields.phone !== undefined ? contact.phoneFieldId : contact.emailFieldId)?.focus();
      return;
    }
    const found = validateCouponLead(leadValues);
    if (found.acceptsPrivacy !== undefined || found.name !== undefined) {
      fail(found.acceptsPrivacy ?? found.name ?? '');
      document.getElementById('launch-acceptsPrivacy')?.focus();
      return;
    }
    setIsSending(true);
    setMessage(undefined);
    try {
      const grant = await publicApi.requestCoupon({ name: contact.name.trim(), phone: contact.phone, email: contact.email.trim(), acceptsPrivacy: true });
      trackCouponRequest();
      if (grant.couponCode === null) {
        setIsFailure(false);
        setMessage(t('campaign.coupon.launchAlreadyRegistered'));
        return;
      }
      onGranted(grant.couponCode, grant.discountPercent);
    } catch (error: unknown) {
      fail(describeError(error));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="launch-option">
      <button type="button" className="launch-option-toggle" aria-expanded={isOpen} aria-controls="launch-option-panel" onClick={() => setIsOpen((current) => !current)}>
        <Icon name="sparkles" /><span>{t('campaign.coupon.launchOption', { percent })}</span><span className="launch-option-badge">{t('campaign.dialog.percentBadge', { percent })}</span>
      </button>
      {isOpen && (
        <div className="launch-option-panel" id="launch-option-panel">
          <p className="portal-note"><Icon name="message" /><span>{t('campaign.coupon.launchHint')}</span></p>
          <div className="form-field consent-field">
            <label htmlFor="launch-acceptsPrivacy">
              <input id="launch-acceptsPrivacy" type="checkbox" checked={hasConsent} onChange={(event) => { setHasConsent(event.target.checked); setMessage(undefined); }} />
              <span>{t('campaign.dialog.consent')}</span>
            </label>
            <PrivacyPolicyNote />
          </div>
          {message !== undefined && <p className={`coupon-field-status${isFailure ? ' is-invalid' : ''}`} role={isFailure ? 'alert' : 'status'}>{message}</p>}
          <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void handleApply()}>
            <Icon name="check" /><span>{isSending ? t('campaign.coupon.launchApplying') : t('campaign.coupon.launchApply')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
