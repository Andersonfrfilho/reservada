// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useRef, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useQuoteForm } from '../../hooks/useQuoteForm';
import { initialPartyOf } from '../../lib/party';
import { maskPhone } from '../../lib/phoneMask';
import type { BookingRequest } from '../BookingContext';
import { CouponField } from '../../campaign/CouponField';
import { useBookedDaysState } from '../hooks/useBookedDays';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShowcase } from '../ShowcaseContext';
import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
import { parseIso, toIso } from '../stayDates';
import { CompanionsAccordion } from './CompanionsAccordion';
import { DraftRestoredNote } from './DraftRestoredNote';
import { AddonFields } from './AddonFields';
import { WelcomeFields } from './WelcomeFields';
import { PartyOffersOptIn } from './PartyOffersOptIn';
import { DateRangePicker } from './DateRangePicker';
import { PartyFields } from './PartyFields';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { WhatsAppAlt } from './WhatsAppAlt';

type QuoteRequestDialogProps = { readonly request: BookingRequest; readonly onClose: () => void };

// The prototype's "Pedir orçamento" (quote-request.js): its own short form, an answer by the contact left, no dates held.
export function QuoteRequestDialog({ request, onClose: onCloseNow }: QuoteRequestDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const showcase = useShowcase();
  const form = useQuoteForm({
    kind: request.kind, packageId: request.packageId ?? '', checkIn: request.checkIn ?? '', checkOut: request.checkOut ?? '',
    guestName: '', guestPhone: '', guestEmail: '', notes: '', couponCode: '',
  }, initialPartyOf(request), `quote:${request.kind}:${request.packageId ?? ''}`);
  const { values, errors } = form;
  const offers = showcase.status === 'ready' ? [...showcase.offers.lodging, ...showcase.offers.event] : [];
  const offer = offers.find((candidate) => candidate.id === values.packageId);
  const limits = { minimum: offer?.details?.booking.allowsSmallerParty === true ? undefined : offer?.details?.booking.minGuests ?? undefined, maximum: offer?.details?.booking.maxGuests ?? (offer !== undefined && offer.capacity > 0 ? offer.capacity : undefined) };
  form.setPartyLimits(limits);
  const { days: blockedDays, isLoading: isLoadingDays } = useBookedDaysState(values.packageId === '' ? undefined : values.packageId);
  const range = { checkIn: parseIso(values.checkIn), checkOut: parseIso(values.checkOut) };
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
          <h2 id="portalDialogTitle">{t('reservation.quote.title')}</h2>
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
                <h3 tabIndex={-1}>{t('reservation.common.received')}</h3>
                <p className="success-code"><Icon name="receipt" /><span>{t('reservation.quote.protocol')} <strong>{form.confirmationCode}</strong></span></p>
                <p className="portal-note"><Icon name="message" /><span>{offer === undefined ? t('reservation.quote.sent') : tNodes('reservation.quote.sentFor', { title: <strong>{offer.title}</strong> })}</span></p>
                <div className="checkout-actions">
                  <button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button>
                  <WhatsAppAlt />
                </div>
              </div>
            ) : (
              <>
                <h3 className="step-title" tabIndex={-1}>{offer?.title ?? t('reservation.quote.fallbackTitle')}</h3>
                <p className="portal-note"><Icon name="edit" /><span>{t('reservation.quote.intro')}</span></p>
                <form className="guest-form" noValidate onSubmit={handleSubmit}>
                  <DraftRestoredNote draft={form.draft} />
                  <div className="form-field">
                    <DateRangePicker id="quoteDates" label={t(values.kind === 'event' ? 'reservation.quote.eventDates' : 'reservation.common.dates')} isCheckOutOptional={values.kind === 'event'} range={range} blockedDays={blockedDays} isLoadingDays={isLoadingDays} isCompact
                      onChange={(next) => { form.setField('checkIn', next.checkIn === undefined ? '' : toIso(next.checkIn)); form.setField('checkOut', next.checkOut === undefined ? '' : toIso(next.checkOut)); }} />
                    <span className="field-error" role="alert">{errors.checkIn ?? errors.checkOut ?? ''}</span>
                  </div>
                  <PartyFields idPrefix="quote" party={form.partyState.party} errors={form.partyState.partyErrors} limits={limits} onChange={form.partyState.setParty} />
                  <CompanionsAccordion idPrefix="quote" drafts={form.partyState.drafts} errors={form.partyState.companionErrors} isCompany={false} months={form.partyState.party.months} onChange={form.partyState.setDrafts} onPickHistory={form.partyState.applyHistoryEntry} />
                  <AddonFields idPrefix="quote" welcome={form.partyState.welcome} onChange={form.partyState.setWelcome} category={values.kind} packageId={values.packageId} checkIn={values.checkIn} isPrepaidQuote={false} />
                  <WelcomeFields idPrefix="quote" welcome={form.partyState.welcome} errors={form.partyState.welcomeErrors} onChange={form.partyState.setWelcome} />
                  <PortalField id="quote-guestName" label={t('reservation.common.name')} icon="user" error={errors.guestName}>
                    <input id="quote-guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} onChange={(event) => form.setField('guestName', event.target.value)} />
                  </PortalField>
                  <PortalField id="quote-guestPhone" label={t('reservation.common.phone')} icon="phone" error={errors.guestPhone}>
                    <input id="quote-guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} onChange={(event) => form.setField('guestPhone', maskPhone(event.target.value))} />
                  </PortalField>
                  <PortalField id="quote-guestEmail" label={t('reservation.common.email')} icon="mail" hint={t('reservation.common.optional')} error={errors.guestEmail}>
                    <input id="quote-guestEmail" type="email" autoComplete="email" value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} onChange={(event) => form.setField('guestEmail', event.target.value)} />
                  </PortalField>
                  <CouponField id="quote-couponCode" value={values.couponCode} onChange={(code) => form.setField('couponCode', code)} onResolved={() => undefined} isPriceShown={false} error={errors.couponCode}
                    contact={{ name: values.guestName, phone: values.guestPhone, email: values.guestEmail, phoneFieldId: 'quote-guestPhone', emailFieldId: 'quote-guestEmail', onMissing: (missing) => form.flagFields({ guestPhone: missing.phone, guestEmail: missing.email }) }} />
                  <PortalField id="quote-notes" label={t('reservation.common.message')} icon="message" hint={t('reservation.common.optional')} error={undefined}>
                    <textarea id="quote-notes" rows={3} maxLength={400} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
                  </PortalField>
                  <PartyOffersOptIn idPrefix="quote" partyState={form.partyState} kind={values.kind} packageId={values.packageId} checkIn={values.checkIn} checkOut={values.checkOut} onUseCoupon={(code) => form.setField('couponCode', code)} />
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
