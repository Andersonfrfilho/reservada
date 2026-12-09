// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useAnimatedClose } from '../hooks/useAnimatedClose';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useCouponLeadForm } from '../hooks/useCouponLeadForm';
import { formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';
import { useScrollLock } from '../showcase/hooks/useScrollLock';
import type { CouponGrant, PublicCampaign } from '../api/types';
import { PrivacyPolicyNote } from '../legal/PrivacyPolicyNote';

type CampaignDialogProps = { readonly campaign: PublicCampaign; readonly onClose: () => void };

function describeOutcome(grant: CouponGrant): string {
  const validity = grant.validTo === null ? '' : ` ${t('campaign.dialog.validUntil', { date: formatIsoDay(grant.validTo) })}`;
  return `${t(grant.outcome === 'created' ? 'campaign.dialog.outcomeCreated' : 'campaign.dialog.outcomeExisting')}${validity}`;
}

// Leaves the contact (WhatsApp, e-mail, optional name, LGPD consent) and gets the code on screen; the same code also goes by e-mail.
export function CampaignDialog({ campaign, onClose: onCloseNow }: CampaignDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const form = useCouponLeadForm();
  const { values, errors, grant } = form;
  const [isCopied, setIsCopied] = useState(false);
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void form.submit();
  }

  async function handleCopy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
    } catch {
      setIsCopied(false);
    }
  }

  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="campaignDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="campaignDialogTitle">{campaign.title}</h2>
          <button type="button" className="icon-button" aria-label={t('campaign.dialog.close')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body">
          <div className="checkout-stage">
            {!campaign.capturesLeads ? (
              <div className="success-panel" role="status">
                <p className="campaign-percent" data-testid="campaign-percent">{t('campaign.dialog.percentBadge', { percent: campaign.discountPercent })}</p>
                <h3 tabIndex={-1}>{t('campaign.dialog.automaticTitle', { percent: campaign.discountPercent })}</h3>
                {campaign.text !== '' && <p className="portal-note"><Icon name="message" /><span>{campaign.text}</span></p>}
                <p className="portal-note"><Icon name="check-circle" /><span>{t('campaign.dialog.automaticInfo')}{campaign.validTo === null ? '' : ` ${t('campaign.dialog.validUntil', { date: formatIsoDay(campaign.validTo) })}`}</span></p>
                {campaign.terms !== '' && <p className="portal-note"><Icon name="message" /><span>{campaign.terms}</span></p>}
                <div className="checkout-actions"><button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>{t('campaign.dialog.done')}</span></button></div>
              </div>
            ) : grant !== undefined ? (
              <div className="success-panel" role="status">
                <h3 tabIndex={-1}>{grant.outcome === 'created' ? t('campaign.dialog.yourCoupon', { percent: grant.discountPercent }) : t('campaign.dialog.alreadyRequested')}</h3>
                {grant.couponCode !== null && (
                  <>
                    <p className="coupon-code" data-testid="coupon-code">{grant.couponCode}</p>
                    <div className="checkout-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => void handleCopy(grant.couponCode ?? '')}><Icon name="copy" /><span>{isCopied ? t('campaign.dialog.copied') : t('campaign.dialog.copyCode')}</span></button>
                    </div>
                  </>
                )}
                <p className="portal-note" data-testid="coupon-outcome"><Icon name="mail" /><span>{describeOutcome(grant)} {t('campaign.dialog.useCode')}</span></p>
                {campaign.terms !== '' && <p className="portal-note"><Icon name="message" /><span>{campaign.terms}</span></p>}
                <div className="checkout-actions"><button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>{t('campaign.dialog.done')}</span></button></div>
              </div>
            ) : (
              <>
                {campaign.text !== '' && <p className="portal-note"><Icon name="message" /><span>{campaign.text}</span></p>}
                <form className="guest-form" noValidate onSubmit={handleSubmit}>
                  <PortalField id="coupon-name" label={t('campaign.dialog.name')} icon="user" hint={t('campaign.coupon.optional')} error={errors.name}>
                    <input id="coupon-name" autoComplete="name" value={values.name} aria-invalid={errors.name !== undefined} aria-describedby="coupon-nameError" onChange={(event) => form.setField('name', event.target.value)} />
                  </PortalField>
                  <PortalField id="coupon-phone" label={t('campaign.dialog.whatsApp')} icon="phone" error={errors.phone}>
                    <input id="coupon-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.phone} aria-invalid={errors.phone !== undefined} aria-describedby="coupon-phoneError" onChange={(event) => form.setField('phone', event.target.value)} />
                  </PortalField>
                  <PortalField id="coupon-email" label={t('campaign.dialog.email')} icon="mail" error={errors.email}>
                    <input id="coupon-email" type="email" autoComplete="email" value={values.email} aria-invalid={errors.email !== undefined} aria-describedby="coupon-emailError" onChange={(event) => form.setField('email', event.target.value)} />
                  </PortalField>
                  <div className="form-field consent-field">
                    <label htmlFor="coupon-acceptsPrivacy">
                      <input id="coupon-acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} aria-describedby="coupon-acceptsPrivacyError" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
                      <span>{t('campaign.dialog.consent')}</span>
                    </label>
                    <PrivacyPolicyNote />
                    <span className="field-error" id="coupon-acceptsPrivacyError" role="alert">{errors.acceptsPrivacy ?? ''}</span>
                  </div>
                  {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
                  <div className="checkout-actions">
                    <button type="submit" className="btn btn-primary" aria-busy={form.isSubmitting} disabled={form.isSubmitting}>
                      <Icon name="check" /><span>{form.isSubmitting ? t('campaign.dialog.sending') : t('campaign.dialog.submit')}</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
