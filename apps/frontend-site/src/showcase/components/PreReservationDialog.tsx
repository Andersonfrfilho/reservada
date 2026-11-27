// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReservationForm } from '../../hooks/useReservationForm';
import { normalizePersonName } from '../../lib/brazilianDocuments';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { focusNext } from '../../lib/focusNext';
import { maskPhone } from '../../lib/phoneMask';
import type { BookingRequest } from '../BookingContext';
import { formatBrl } from '../buildOffers';
import { crossesBlockedDays } from '../bookedNights';
import { useBookedDays } from '../hooks/useBookedDays';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShowcase } from '../ShowcaseContext';
import { parseIso, toIso } from '../stayDates';
import { buildStartRule } from '../packageCalendar';
import { CouponField } from '../../campaign/CouponField';
import { CompanionsEditor } from './CompanionsEditor';
import { PackageBookingSummary } from './PackageBookingSummary';
import { CompanyBookingFields } from './CompanyBookingFields';
import { DateRangePicker } from './DateRangePicker';
import { Icon } from './Icon';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { PortalField } from './PortalField';
import { PreReservationSuccess } from './PreReservationSuccess';
import { WhatsAppAlt } from './WhatsAppAlt';
import { PrivacyPolicyNote } from '../../legal/PrivacyPolicyNote';

const PHONE_FULL_LENGTH = 11;

type Stage = 'details' | 'companions';

type PreReservationDialogProps = { readonly request: BookingRequest; readonly onClose: () => void };

export function PreReservationDialog({ request, onClose }: PreReservationDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const showcase = useShowcase();
  const { guest } = useGuest();
  const requested = showcase.status === 'ready' ? showcase.offers.all.find((offer) => offer.id === request.packageId) : undefined;
  const form = useReservationForm({
    kind: request.kind, packageId: request.packageId ?? '', checkIn: request.checkIn ?? '', checkOut: request.checkOut ?? '',
    guests: String(request.guests ?? 2),
    priceOptionKey: requested?.details?.pricing.mode === 'profile' ? requested.details.pricing.profiles[0]?.key ?? '' : '',
  });
  const { values, errors } = form;
  const [stage, setStage] = useState<Stage>('details');
  const [nextCompanionKey, setNextCompanionKey] = useState(1);
  const [couponPercent, setCouponPercent] = useState<number | undefined>(undefined);
  const guestCount = Number(values.guests);
  const hasRoomForCompanions = Number.isInteger(guestCount) && guestCount > 1;
  const range = { checkIn: parseIso(values.checkIn), checkOut: parseIso(values.checkOut) };
  const lodgingOffers = showcase.status === 'ready' ? showcase.offers.lodging : [];
  const eventOffers = showcase.status === 'ready' ? showcase.offers.event : [];
  const offers = [...lodgingOffers, ...eventOffers];
  const packageOptions: readonly SelectOption[] = [
    { id: '', label: 'Ainda não sei' },
    ...lodgingOffers.map((offer) => ({ id: offer.id, label: offer.title, group: 'Hospedagem' })),
    ...eventOffers.map((offer) => ({ id: offer.id, label: offer.title, group: 'Eventos' })),
  ];
  const selected = offers.find((offer) => offer.id === values.packageId);
  const blockedDays = useBookedDays(values.packageId === '' ? undefined : values.packageId);
  const startRule = buildStartRule({ offer: selected, blocked: blockedDays });
  const profiles = selected?.details?.pricing.mode === 'profile' ? selected.details.pricing.profiles : [];
  const { setField } = form;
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
    const fixedEnd = startRule?.endFor?.(checkIn);
    if (startRule?.endFor !== undefined && toIso(fixedEnd ?? checkIn) !== (checkOut === undefined ? toIso(checkIn) : toIso(checkOut))) setField('checkOut', fixedEnd === undefined ? '' : toIso(fixedEnd));
  }, [blockedDays, range, isInclusive, startRule, setField]);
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
    if (stage === 'details' && hasRoomForCompanions) {
      if (form.validateDetails()) setStage('companions');
      return;
    }
    const outcome = await form.submit();
    if (outcome === 'companions' || outcome === 'details') setStage(outcome);
  }

  function handleCompanionsChange(drafts: Parameters<typeof form.setCompanions>[0]): void {
    setNextCompanionKey((current) => current + 1);
    form.setCompanions(drafts);
  }

  const title = values.kind === 'event' ? 'Reservar data do evento' : 'Reservar';
  return (
    <div className="checkout-scrim" onClick={handleScrimClick}>
      <div className="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{title}</h2>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body">
          <div className="checkout-stage">
            {form.confirmationCode !== undefined ? (
              <PreReservationSuccess code={form.confirmationCode} title={selected?.title} onClose={onClose} />
            ) : (
              <>
                <h3 className="step-title" tabIndex={-1}>{selected?.title ?? 'Pedido de reserva'}</h3>
                <p className="portal-note">
                  <Icon name="calendar" />
                  <span>É um pedido de pré-reserva: a equipe confirma a data e o valor, e o status aparece na sua Área do hóspede. Nenhum pagamento é feito aqui.</span>
                </p>
                <form className="guest-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
                  {stage === 'details' ? (
                  <>
                  <PortalField id="portalPackage" label="Pacote" icon="home" error={undefined}>
                    <SelectMenu id="portalPackage" label="Pacote" value={values.packageId} options={packageOptions} onChange={handlePackageChange} />
                  </PortalField>
                  <div className="form-field">
                    <DateRangePicker id="portalDates" label={values.kind === 'event' ? 'Data do evento' : 'Datas'} range={range} isCheckOutOptional={values.kind === 'event'} blockedDays={blockedDays} isCompact startRule={startRule}
                      onChange={(next) => { form.setField('checkIn', next.checkIn === undefined ? '' : toIso(next.checkIn)); form.setField('checkOut', next.checkOut === undefined ? '' : toIso(next.checkOut)); }} />
                    <span className="field-error" id="checkInError" role="alert">{errors.checkIn ?? ''}</span>
                    <span className="field-error" id="checkOutError" role="alert">{errors.checkOut ?? ''}</span>
                  </div>
                  {profiles.length > 0 && (
                    <PortalField id="portalPriceOption" label="Opção" icon="heart" error={undefined}>
                      <SelectMenu id="portalPriceOption" label="Opção" value={values.priceOptionKey} options={profiles.map((profile) => ({ id: profile.key, label: `${profile.label} · ${formatBrl(profile.priceCents)}` }))} onChange={(key) => form.setField('priceOptionKey', key)} />
                    </PortalField>
                  )}
                  <PackageBookingSummary offer={selected} checkIn={values.checkIn} checkOut={values.checkOut} priceOptionKey={values.priceOptionKey} discountPercent={couponPercent} />
                  <PortalField id="guests" label="Pessoas" icon="users" error={errors.guests}>
                    <input id="guests" type="number" inputMode="numeric" min={1} value={values.guests} aria-invalid={errors.guests !== undefined} aria-describedby="guestsError" onChange={(event) => form.setField('guests', event.target.value)} />
                  </PortalField>
                  {hasRoomForCompanions && <p className="portal-note"><Icon name="users" /><span>Na próxima etapa você informa quem vai com você (opcional).</span></p>}
                  <PortalField id="guestName" label="Nome" icon="user" error={errors.guestName}>
                    <input id="guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby="guestNameError" onBlur={() => form.setField('guestName', normalizePersonName(values.guestName))} onChange={(event) => form.setField('guestName', event.target.value)} />
                  </PortalField>
                  <PortalField id="guestPhone" label="Telefone" icon="phone" error={errors.guestPhone}>
                    <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby="guestPhoneError" onChange={(event) => handlePhoneChange(event.target.value)} />
                  </PortalField>
                  {guest === undefined && (
                    <PortalField id="guestCpf" label="CPF" icon="lock" hint="para você acompanhar a reserva" error={errors.guestCpf}>
                      <input id="guestCpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={values.guestCpf} aria-invalid={errors.guestCpf !== undefined} aria-describedby="guestCpfError" onChange={(event) => handleCpfChange(event.target.value)} />
                    </PortalField>
                  )}
                  <PortalField id="guestEmail" label="E-mail" icon="mail" hint="opcional" error={errors.guestEmail}>
                    <input id="guestEmail" type="email" autoComplete="email" value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} aria-describedby="guestEmailError" onChange={(event) => form.setField('guestEmail', event.target.value)} />
                  </PortalField>
                  <CouponField id="couponCode" value={values.couponCode} onChange={(code) => form.setField('couponCode', code)} onResolved={setCouponPercent} />
                  <CompanyBookingFields form={form} />
                  <PortalField id="notes" label="Mensagem" icon="message" hint="opcional" error={undefined}>
                    <textarea id="notes" rows={3} maxLength={1000} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
                  </PortalField>
                  <div className="form-field consent-field">
                    <label htmlFor="acceptsPrivacy">
                      <input id="acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} aria-describedby="acceptsPrivacyError" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
                      <span>Aceito que meus dados sejam usados só para tratar este pedido (LGPD)</span>
                    </label>
                    <PrivacyPolicyNote />
                    <span className="field-error" id="acceptsPrivacyError" role="alert">{errors.acceptsPrivacy ?? ''}</span>
                  </div>
                  </>
                  ) : (
                    <>
                      <h4 className="step-subtitle" tabIndex={-1}>Quem vai com você?</h4>
                      <p className="portal-note"><Icon name="users" /><span>Opcional: você já conta como uma das {guestCount} pessoas, então cabem até {guestCount - 1}. {values.isCompany ? 'Como a reserva é de uma empresa, cada pessoa precisa de documento e os adultos de celular.' : 'Se preferir, a equipe pergunta depois, ou você completa em Minha conta.'}</span></p>
                      <CompanionsEditor drafts={form.companions} errors={form.companionErrors} maximum={guestCount - 1} isCompany={values.isCompany} nextKey={nextCompanionKey} onChange={handleCompanionsChange} />
                    </>
                  )}
                  {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
                  <div className="checkout-actions">
                    <WhatsAppAlt />
                    {stage === 'companions' && <button type="button" className="btn btn-ghost" onClick={() => setStage('details')}><Icon name="arrow-left" /><span>Voltar</span></button>}
                    <button type="submit" className="btn btn-primary" aria-busy={form.isSubmitting} disabled={form.isSubmitting}>
                      <Icon name={stage === 'details' && hasRoomForCompanions ? 'arrow-right' : 'check'} />
                      <span>{form.isSubmitting ? 'Enviando…' : stage === 'details' && hasRoomForCompanions ? 'Continuar: quem vai com você' : 'Enviar pedido'}</span>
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
