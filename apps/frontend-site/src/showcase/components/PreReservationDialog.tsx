// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import { useIsPrepaidBooking, useIsUndecidedPackageAllowed } from '../../context/SiteContext';
import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReservationForm } from '../../hooks/useReservationForm';
import { normalizePersonName } from '../../lib/brazilianDocuments';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { focusNext } from '../../lib/focusNext';
import { maskPhone } from '../../lib/phoneMask';
import type { BookingRequest } from '../BookingContext';
import { canAskAboutPet, hasAutomaticProfiles, quoteProfile } from '../../../../api/src/shared/booking/packageBookingRules';
import type { StayQuoteBody } from '../../api/types';
import { formatBrl } from '../buildOffers';
import { holdOutcomeOf, isDiscountMissingFromHold, preReservationIntroKey } from '../holdCopy';
import { useStayCalendar } from '../hooks/useStayCalendar';
import { useStayQuote } from '../hooks/useStayQuote';
import { crossesBlockedDays } from '../bookedNights';
import { useBookedDaysState } from '../hooks/useBookedDays';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShowcase } from '../ShowcaseContext';
import { t } from '../../i18n/messages';
import { addDays, parseIso, toIso, today } from '../stayDates';
import { buildStartRule, firstAvailableStay, fixedEndCorrection } from '../packageCalendar';
import { CouponField } from '../../campaign/CouponField';
import { CompanionsAccordion } from './CompanionsAccordion';
import { DraftRestoredNote } from './DraftRestoredNote';
import { CribSwitch } from './CribSwitch';
import { AddonFields } from './AddonFields';
import { WelcomeFields } from './WelcomeFields';
import { PartyOffersOptIn } from './PartyOffersOptIn';
import { PartyFields } from './PartyFields';
import { babiesOf, childrenAgesOf, initialPartyOf } from '../../lib/party';
import { PackageBookingSummary } from './PackageBookingSummary';
import { offeredPaymentMethods } from '../../lib/paymentMethods';
import { CompanyBookingFields } from './CompanyBookingFields';
import { DateRangePicker } from './DateRangePicker';
import { Icon } from './Icon';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { PortalField } from './PortalField';
import { PreReservationSuccess } from './PreReservationSuccess';
import { SecurityDepositTermField } from './SecurityDepositTermField';
import { CaptchaField } from '../../captcha/CaptchaField';
import { WhatsAppAlt } from './WhatsAppAlt';
import { PrivacyPolicyNote } from '../../legal/PrivacyPolicyNote';
import { Price } from './Price';

const PHONE_FULL_LENGTH = 11;

type PreReservationDialogProps = { readonly request: BookingRequest; readonly onClose: () => void };

export function PreReservationDialog({ request, onClose: onCloseNow }: PreReservationDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const showcase = useShowcase();
  const { guest } = useGuest();
  const requested = showcase.status === 'ready' ? showcase.offers.all.find((offer) => offer.id === request.packageId) : undefined;
  const form = useReservationForm({
    kind: request.kind, packageId: request.packageId ?? '', checkIn: request.checkIn ?? '', checkOut: request.checkOut ?? '',
    party: initialPartyOf(request),
    priceOptionKey: requested?.details?.pricing.mode === 'profile' ? requested.details.pricing.profiles[0]?.key ?? '' : '',
  }, `booking:${request.kind}:${request.packageId ?? ''}`);
  const { values, errors } = form;
  const [couponPercent, setCouponPercent] = useState<number | undefined>(undefined);
  // The estimate comes from the server's quote, which applies the automatic offer by itself; a typed code joins it only after the field checked it (each quote with a code is rate limited).
  const quotedCouponCode = values.couponCode !== '' && couponPercent !== undefined ? values.couponCode : '';
  const range = { checkIn: parseIso(values.checkIn), checkOut: parseIso(values.checkOut) };
  const lodgingOffers = showcase.status === 'ready' ? showcase.offers.lodging : [];
  const eventOffers = showcase.status === 'ready' ? showcase.offers.event : [];
  const offers = [...lodgingOffers, ...eventOffers];
  const isUndecidedAllowed = useIsUndecidedPackageAllowed();
  const isPrepaidSite = useIsPrepaidBooking() && values.kind === 'lodging';
  const packageOptions: readonly SelectOption[] = [
    ...(isUndecidedAllowed ? [{ id: '', label: t('reservation.preReservation.notSure') }] : values.packageId === '' ? [{ id: '', label: t('reservation.preReservation.choosePackage') }] : []),
    ...lodgingOffers.map((offer) => ({ id: offer.id, label: offer.title, group: t('reservation.preReservation.groupLodging') })),
    ...eventOffers.map((offer) => ({ id: offer.id, label: offer.title, group: t('reservation.preReservation.groupEvents') })),
  ];
  const selected = offers.find((offer) => offer.id === values.packageId);
  const { days: blockedDays, isLoading: isLoadingDays } = useBookedDaysState(values.packageId === '' ? undefined : values.packageId);
  const stayCalendar = useStayCalendar();
  const startRule = buildStartRule({ offer: selected, blocked: blockedDays, calendar: stayCalendar });
  form.setPartyLimits({ minimum: selected?.details?.booking.allowsSmallerParty === true ? undefined : selected?.details?.booking.minGuests ?? undefined, maximum: selected?.details?.booking.maxGuests ?? (selected !== undefined && selected.capacity > 0 ? selected.capacity : undefined) });
  const pricing = selected?.details?.pricing;
  form.setPricing(pricing);
  const isAutomatic = pricing !== undefined && hasAutomaticProfiles(pricing);
  const party = { adults: form.partyState.party.adults, children: form.partyState.party.children };
  const automaticQuote = isAutomatic ? quoteProfile({ pricing, party: { ...party, hasPet: values.hasPet, babies: babiesOf(form.partyState.party) }, translate: t }) : undefined;
  const automaticProfile = automaticQuote?.profile;
  const profiles = pricing?.mode === 'profile' && !isAutomatic ? pricing.profiles : [];
  const { setField } = form;
  const childrenAges = childrenAgesOf(form.partyState.party);
  const isQuoteComplete = selected !== undefined && values.checkIn !== '' && childrenAges !== undefined && childrenAges.length === party.children;
  const priceOptionKey = isAutomatic ? automaticProfile?.key ?? '' : values.priceOptionKey;
  const quote = useStayQuote(isQuoteComplete ? ({
    packageId: selected.id, checkIn: values.checkIn, checkOut: values.checkOut === '' ? null : values.checkOut, adults: party.adults, childrenAges, hasPet: values.hasPet, priceOptionKey: priceOptionKey === '' ? null : priceOptionKey,
    ...(quotedCouponCode === '' ? {} : { couponCode: quotedCouponCode, contact: { phone: values.guestPhone.replace(/\D/g, ''), email: values.guestEmail.trim() } }),
  } satisfies StayQuoteBody) : undefined);
  const holdOutcome = holdOutcomeOf({ isPrepaidSite, quote });
  form.setOfferedPaymentMethods(offeredPaymentMethods({ quote, isBoletoAllowed: true }));
  // A code the quote refused for this contact (already used, out of date) is not sent: the booking goes ahead at the full price the summary shows.
  const isCouponRefused = quote?.status === 'priced' && quote.coupon?.status === 'invalid';
  form.setAppliedCouponCode(quotedCouponCode !== '' && !isCouponRefused ? quotedCouponCode : '');
  function removeCoupon(): void {
    form.setField('couponCode', '');
    setCouponPercent(undefined);
  }
  const securityDeposit = holdOutcome !== 'request' && quote?.status === 'priced' ? quote.securityDeposit ?? undefined : undefined;
  form.setSecurityDepositTermRequired(securityDeposit !== undefined);
  const isEvent = values.kind === 'event';
  const isInclusive = isEvent || selected?.holdsCheckoutDay === true;
  // Dates that no longer fit the chosen package (held days, a start day it does not take) are cleared; a fixed length moves the end.
  useEffect(() => {
    const { checkIn, checkOut } = range;
    if (checkIn === undefined) return;
    const isRefused = crossesBlockedDays({ checkIn, checkOut, blocked: blockedDays, isInclusive }) || (startRule !== undefined && !startRule.isAllowed(checkIn));
    if (isRefused) {
      setField('checkIn', '');
      setField('checkOut', '');
      return;
    }
    const correctedCheckOut = fixedEndCorrection({ startRule, checkIn, checkOut });
    if (correctedCheckOut !== undefined) setField('checkOut', correctedCheckOut);
  }, [blockedDays, range, isInclusive, startRule, setField]);
  // Opening with no dates (the detail page's "Reservar") starts on the first period the package sells; it follows the held days
  // and the company calendar as they load, and stops the moment the guest picks or types dates of their own.
  const isDatesTouched = useRef(request.checkIn !== undefined);
  const autoPicked = useRef('');
  useEffect(() => {
    if (isDatesTouched.current || selected === undefined || (values.checkIn !== '' && values.checkIn !== autoPicked.current)) return;
    const first = firstAvailableStay({ startRule, from: addDays(today(), 1), blocked: blockedDays, isInclusive, isSingleDate: values.kind === 'event' });
    const nextCheckOut = first?.checkOut === undefined ? '' : toIso(first.checkOut);
    if (first === undefined || (values.checkIn === toIso(first.checkIn) && values.checkOut === nextCheckOut)) return;
    autoPicked.current = toIso(first.checkIn);
    setField('checkIn', toIso(first.checkIn));
    setField('checkOut', nextCheckOut);
  }, [selected, startRule, blockedDays, isInclusive, values.kind, values.checkIn, values.checkOut, setField]);
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handlePackageChange(packageId: string): void {
    form.setField('packageId', packageId);
    const offer = offers.find((candidate) => candidate.id === packageId);
    if (offer?.packageCategory !== undefined) form.setField('kind', offer.packageCategory);
    const firstProfile = offer?.details?.pricing.mode === 'profile' ? offer.details.pricing.profiles[0]?.key : undefined;
    form.setField('priceOptionKey', firstProfile ?? '');
  }

  function handlePhoneChange(raw: string): void {
    const masked = maskPhone(raw);
    form.setField('guestPhone', masked);
    if (masked.replace(/\D/g, '').length === PHONE_FULL_LENGTH) focusNext(guest === undefined ? 'guestCpf' : 'guestEmail');
  }

  function handleCpfChange(raw: string): void {
    const masked = maskCpf(raw);
    form.setField('guestCpf', masked);
    if (isValidCpf(masked)) focusNext('guestEmail');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await form.submit();
  }

  const title = t(values.kind === 'event' ? 'reservation.preReservation.titleEvent' : 'reservation.preReservation.title');
  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{title}</h2>
          <button type="button" className="icon-button" aria-label={t('reservation.common.close')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body">
          <div className="checkout-stage">
            {form.confirmationCode !== undefined ? (
              <PreReservationSuccess code={form.confirmationCode} title={selected?.title} hold={form.confirmationHold} payment={form.confirmationPayment} statusToken={form.confirmationStatusToken} isGuestSignedIn={guest !== undefined} isDiscountMissing={isDiscountMissingFromHold({ quote, hold: form.confirmationHold })} onClose={onClose} />
            ) : (
              <>
                <h3 className="step-title" tabIndex={-1}>{selected?.title ?? t('reservation.preReservation.fallbackTitle')}</h3>
                <p className="portal-note">
                  <Icon name="calendar" />
                  <span>{t(preReservationIntroKey(holdOutcome))}</span>
                </p>
                <form className="guest-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
                  <DraftRestoredNote draft={form.draft} />
                  <PortalField id="portalPackage" label={t('reservation.preReservation.package')} icon="home" error={errors.packageId}>
                    <SelectMenu id="portalPackage" label={t('reservation.preReservation.package')} value={values.packageId} options={packageOptions} onChange={handlePackageChange} />
                  </PortalField>
                  <div className="form-field">
                    <DateRangePicker id="portalDates" label={t(values.kind === 'event' ? 'reservation.preReservation.eventDate' : 'reservation.common.dates')} range={range} isCheckOutOptional={values.kind === 'event'} blockedDays={blockedDays} isLoadingDays={isLoadingDays} isCompact startRule={startRule}
                      onChange={(next) => { isDatesTouched.current = true; form.setField('checkIn', next.checkIn === undefined ? '' : toIso(next.checkIn)); form.setField('checkOut', next.checkOut === undefined ? '' : toIso(next.checkOut)); }} />
                    <span className="field-error" id="checkInError" role="alert">{errors.checkIn ?? ''}</span>
                    <span className="field-error" id="checkOutError" role="alert">{errors.checkOut ?? ''}</span>
                  </div>
                  {profiles.length > 0 && (
                    <PortalField id="portalPriceOption" label={t('reservation.preReservation.option')} icon="heart" error={undefined}>
                      <SelectMenu id="portalPriceOption" label={t('reservation.preReservation.option')} value={values.priceOptionKey} options={profiles.map((profile) => ({ id: profile.key, label: `${profile.label} · ${formatBrl(profile.priceCents)}` }))} onChange={(key) => form.setField('priceOptionKey', key)} />
                    </PortalField>
                  )}
                  <PartyFields idPrefix="res" party={form.partyState.party} errors={form.partyState.partyErrors} limits={{ minimum: selected?.details?.booking.allowsSmallerParty === true ? undefined : selected?.details?.booking.minGuests ?? undefined, maximum: selected?.details?.booking.maxGuests ?? (selected !== undefined && selected.capacity > 0 ? selected.capacity : undefined) }} onChange={form.partyState.setParty} />
                  {isAutomatic && (
                    <div className="profile-choice">
                      {canAskAboutPet({ pricing, party }) && <CribSwitch id="resPet" label={t('reservation.preReservation.bringingPet')} isOn={values.hasPet} onChange={(isOn) => form.setField('hasPet', isOn)} />}
                      <p className="portal-note" role="status"><Icon name={automaticProfile === undefined ? 'x-circle' : 'heart'} /><span>{automaticProfile === undefined ? t('stay.rules.profileNoMatch') : <>{t('reservation.preReservation.option')}: <strong>{automaticProfile.label}</strong> · <Price cents={automaticProfile.priceCents} /></>}</span></p>
                    </div>
                  )}
                  <CompanionsAccordion idPrefix="res" drafts={form.partyState.drafts} errors={form.partyState.companionErrors} isCompany={values.isCompany} months={form.partyState.party.months} onChange={form.partyState.setDrafts} onPickHistory={form.partyState.applyHistoryEntry} />
                  <AddonFields idPrefix="res" welcome={form.partyState.welcome} onChange={form.partyState.setWelcome} category={values.kind} packageId={values.packageId} checkIn={values.checkIn} isPrepaidQuote={holdOutcome !== 'request'} />
                  <WelcomeFields idPrefix="res" welcome={form.partyState.welcome} errors={form.partyState.welcomeErrors} onChange={form.partyState.setWelcome} />
                  <PortalField id="guestName" label={t('reservation.common.name')} icon="user" error={errors.guestName}>
                    <input id="guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby="guestNameError" onBlur={() => form.setField('guestName', normalizePersonName(values.guestName))} onChange={(event) => form.setField('guestName', event.target.value)} />
                  </PortalField>
                  <PortalField id="guestPhone" label={t('reservation.common.phone')} icon="phone" error={errors.guestPhone}>
                    <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby="guestPhoneError" onChange={(event) => handlePhoneChange(event.target.value)} />
                  </PortalField>
                  {(guest === undefined || form.needsPayerCpf) && (
                    <PortalField id="guestCpf" label="CPF" icon="lock" hint={t(guest === undefined ? 'reservation.preReservation.cpfHint' : 'reservation.preReservation.payerCpfHint')} error={errors.guestCpf}>
                      <input id="guestCpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={values.guestCpf} aria-invalid={errors.guestCpf !== undefined} aria-describedby="guestCpfError" onChange={(event) => handleCpfChange(event.target.value)} />
                    </PortalField>
                  )}
                  <PortalField id="guestEmail" label={t('reservation.common.email')} icon="mail" hint={t('reservation.common.optional')} error={errors.guestEmail}>
                    <input id="guestEmail" type="email" autoComplete="email" value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} aria-describedby="guestEmailError" onChange={(event) => form.setField('guestEmail', event.target.value)} />
                  </PortalField>
                  <CouponField id="couponCode" value={values.couponCode} onChange={(code) => form.setField('couponCode', code)} onResolved={setCouponPercent} isPriceShown={quote?.status === 'priced'} error={errors.couponCode ?? (quote?.status === 'priced' && quote.coupon?.status === 'invalid' ? quote.coupon.message ?? undefined : undefined)}
                    contact={{ name: values.guestName, phone: values.guestPhone, email: values.guestEmail, phoneFieldId: 'guestPhone', emailFieldId: 'guestEmail', onMissing: (missing) => form.flagFields({ guestPhone: missing.phone, guestEmail: missing.email }) }} />
                  <CompanyBookingFields form={form} />
                  <PortalField id="notes" label={t('reservation.common.message')} icon="message" hint={t('reservation.common.optional')} error={undefined}>
                    <textarea id="notes" rows={3} maxLength={1000} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
                  </PortalField>
                  <PartyOffersOptIn idPrefix="res" partyState={form.partyState} kind={values.kind} packageId={values.packageId} checkIn={values.checkIn} checkOut={values.checkOut} onUseCoupon={(code) => form.setField('couponCode', code)} />
                  {securityDeposit !== undefined && (
                    <SecurityDepositTermField requirement={securityDeposit} acceptedVersion={values.securityDepositTermVersion} error={errors.securityDepositTermVersion}
                      onChange={(version) => form.setField('securityDepositTermVersion', version)} />
                  )}
                  <div className="form-field consent-field">
                    <label htmlFor="acceptsPrivacy">
                      <input id="acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} aria-describedby="acceptsPrivacyError" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
                      <span>{t('reservation.common.consent')}</span>
                    </label>
                    <PrivacyPolicyNote />
                    <span className="field-error" id="acceptsPrivacyError" role="alert">{errors.acceptsPrivacy ?? ''}</span>
                  </div>
                  <PackageBookingSummary offer={selected} checkIn={values.checkIn} checkOut={values.checkOut} priceOptionKey={priceOptionKey} party={{ ...party, hasPet: values.hasPet, babies: babiesOf(form.partyState.party) }} quote={quote} isPayingInFull={values.payInFull} onPayInFullChange={(isFull) => form.setField('payInFull', isFull)} paymentMethod={values.paymentMethod === '' ? undefined : values.paymentMethod} onPaymentMethodChange={(method) => form.setField('paymentMethod', method)} onRemoveCoupon={removeCoupon} />
                  <CaptchaField />
                  {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
                  <div className="checkout-actions">
                    <WhatsAppAlt />
                    <button type="submit" className="btn btn-primary" aria-busy={form.isSubmitting} disabled={form.isSubmitting}>
                      <Icon name="check" />
                      <span>{t(form.isSubmitting ? (holdOutcome === 'hold' ? 'reservation.preReservation.generatingPayment' : 'reservation.common.sending') : holdOutcome === 'hold' ? 'reservation.preReservation.reserveAndPay' : 'reservation.common.sendRequest')}</span>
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
