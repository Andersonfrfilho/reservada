// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useRef, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useVisitRequestForm } from '../../hooks/useVisitRequestForm';
import { PrivacyPolicyNote } from '../../legal/PrivacyPolicyNote';
import { maskPhone } from '../../lib/phoneMask';
import { VISIT_OCCASION_OPTIONS } from '../../lib/visitRequestValidation';
import { useEventSpaceBlockedDays } from '../hooks/useEventSpaceBlockedDays';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShowcase } from '../ShowcaseContext';
import { t } from '../../i18n/messages';
import { parseIso, toIso } from '../stayDates';
import { DateRangePicker } from './DateRangePicker';
import { DraftRestoredNote } from './DraftRestoredNote';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { WhatsAppAlt } from './WhatsAppAlt';

const NO_PREFERENCE = '';

function buildVisitTimeOptions(): readonly SelectOption[] {
  return [
    { id: NO_PREFERENCE, label: t('reservation.visit.noPreference') },
    ...Array.from({ length: 19 }, (_, index) => {
      const minutes = 8 * 60 + index * 30;
      const label = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      return { id: label, label };
    }),
  ];
}

// "Conheça a disponibilidade": the visitor leaves the wished event date and asks to visit the space; the team answers from the panel.
export function VisitRequestDialog({ onClose: onCloseNow }: { readonly onClose: () => void }): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const showcase = useShowcase();
  const eventPackageIds = showcase.status === 'ready' ? showcase.offers.event.map((offer) => offer.id) : [];
  const blockedDays = useEventSpaceBlockedDays(eventPackageIds);
  const form = useVisitRequestForm(blockedDays);
  const { values, errors } = form;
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

  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{t('reservation.visit.title')}</h2>
          <button type="button" className="icon-button" aria-label={t('reservation.common.close')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body">
          <div className="checkout-stage">
            {form.confirmationCode !== undefined ? (
              <div className="success-panel" role="status">
                <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
                  <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
                  <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
                </svg>
                <h3 tabIndex={-1}>{t('reservation.visit.received')}</h3>
                <p className="success-code"><Icon name="receipt" /><span>{t('reservation.quote.protocol')} <strong>{form.confirmationCode}</strong></span></p>
                <p className="portal-note"><Icon name="message" /><span>{t('reservation.visit.sentNote')}</span></p>
                <div className="checkout-actions">
                  <button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button>
                  <WhatsAppAlt />
                </div>
              </div>
            ) : (
              <>
                <p className="portal-note"><Icon name="edit" /><span>{t('reservation.visit.intro')}</span></p>
                <form className="guest-form" noValidate onSubmit={handleSubmit}>
                  <DraftRestoredNote draft={form.draft} />
                  <PortalField id="visit-guestName" label={t('reservation.common.name')} icon="user" error={errors.guestName}>
                    <input id="visit-guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} onChange={(event) => form.setField('guestName', event.target.value)} />
                  </PortalField>
                  <PortalField id="visit-guestPhone" label={t('reservation.common.phone')} icon="phone" error={errors.guestPhone}>
                    <input id="visit-guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined}
                      onChange={(event) => form.setField('guestPhone', maskPhone(event.target.value))} />
                  </PortalField>
                  <div className="form-field">
                    <DateRangePicker id="visitEventDate" label={t('reservation.visit.eventDate')} isSingleDate isCompact blockedDays={blockedDays}
                      range={{ checkIn: parseIso(values.eventDate), checkOut: undefined }} onChange={(next) => form.setField('eventDate', next.checkIn === undefined ? '' : toIso(next.checkIn))} />
                    <span className="field-error" role="alert">{errors.eventDate ?? ''}</span>
                  </div>
                  <PortalField id="visit-guests" label={t('reservation.visit.guests')} icon="users" error={errors.guests}>
                    <input id="visit-guests" type="number" inputMode="numeric" min={1} max={2000} value={values.guests} aria-invalid={errors.guests !== undefined} onChange={(event) => form.setField('guests', event.target.value)} />
                  </PortalField>
                  <div className="form-field">
                    <SelectMenu id="visitOccasion" label={t('reservation.visit.occasion')} value={values.occasionKind} options={VISIT_OCCASION_OPTIONS}
                      onChange={(next) => form.setField('occasionKind', VISIT_OCCASION_OPTIONS.find((option) => option.id === next)?.id ?? 'other')} />
                  </div>
                  {values.occasionKind === 'other' && (
                    <PortalField id="visit-occasionNote" label={t('reservation.visit.occasionNote')} icon="sparkles" error={errors.occasionNote}>
                      <input id="visit-occasionNote" maxLength={120} value={values.occasionNote} aria-invalid={errors.occasionNote !== undefined} onChange={(event) => form.setField('occasionNote', event.target.value)} />
                    </PortalField>
                  )}
                  <div className="form-field">
                    <DateRangePicker id="visitDate" label={t('reservation.visit.visitDate')} isSingleDate isCompact
                      range={{ checkIn: parseIso(values.visitDate), checkOut: undefined }} onChange={(next) => form.setField('visitDate', next.checkIn === undefined ? '' : toIso(next.checkIn))} />
                    <span className="field-error" role="alert">{errors.visitDate ?? ''}</span>
                  </div>
                  <div className="form-field">
                    <SelectMenu id="visitTime" label={t('reservation.visit.visitTime')} value={values.visitTime} options={buildVisitTimeOptions()} onChange={(next) => form.setField('visitTime', next)} />
                  </div>
                  <PortalField id="visit-message" label={t('reservation.common.message')} icon="message" hint={t('reservation.common.optional')} error={undefined}>
                    <textarea id="visit-message" rows={3} maxLength={1000} value={values.message} onChange={(event) => form.setField('message', event.target.value)} />
                  </PortalField>
                  <div className="form-field consent-field">
                    <label htmlFor="visit-acceptsPrivacy">
                      <input id="visit-acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
                      <span>{t('reservation.common.consent')}</span>
                    </label>
                    <PrivacyPolicyNote />
                    <span className="field-error" role="alert">{errors.acceptsPrivacy ?? ''}</span>
                  </div>
                  {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
                  <div className="checkout-actions">
                    <WhatsAppAlt />
                    <button type="submit" className="btn btn-primary" aria-busy={form.isSubmitting} disabled={form.isSubmitting}>
                      <Icon name="check" /><span>{t(form.isSubmitting ? 'reservation.common.sending' : 'reservation.common.sendRequest')}</span>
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
