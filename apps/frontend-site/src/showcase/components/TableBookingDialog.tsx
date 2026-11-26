// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useGuest } from '../../context/GuestContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useTableBookingForm } from '../../hooks/useTableBookingForm';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { focusNext } from '../../lib/focusNext';
import { maskPhone } from '../../lib/phoneMask';
import { MAXIMUM_TABLE_PEOPLE } from '../../lib/tableBookingValidation';
import { describeOpenIntervals, isClosedOn, listTimeSlots } from '../../lib/tableHours';
import { useBusinessHours } from '../hooks/useBusinessHours';
import { useDishMenu } from '../hooks/useDishMenu';
import { useScrollLock } from '../hooks/useScrollLock';
import { formatFullDate, parseIso, toIso } from '../stayDates';
import { DateRangePicker } from './DateRangePicker';
import { DishPicker, toOrderLines, type DishDraft } from './DishPicker';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu } from './SelectMenu';

const PHONE_FULL_LENGTH = 11;

type TableBookingDialogProps = { readonly onClose: () => void };

export function TableBookingDialog({ onClose }: TableBookingDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const { guest } = useGuest();
  const form = useTableBookingForm();
  const { values, errors, result } = form;
  const [draft, setDraft] = useState<DishDraft>({});
  const [isOrdering, setIsOrdering] = useState(false);
  const hours = useBusinessHours();
  const date = parseIso(values.date);
  const slots = useMemo(() => (date === undefined ? [] : listTimeSlots({ hours, date, now: new Date() })), [hours, date]);
  const menu = useDishMenu({ date: isOrdering ? values.date : '', time: isOrdering ? values.time : '' });
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handleDateChange(next: Date | undefined): void {
    form.setField('date', next === undefined ? '' : toIso(next));
    form.setField('time', '');
    setDraft({});
  }

  function handleTimeChange(time: string): void {
    form.setField('time', time);
    setDraft({});
  }

  function handlePhoneChange(raw: string): void {
    const masked = maskPhone(raw);
    form.setField('guestPhone', masked);
    if (masked.replace(/\D/g, '').length === PHONE_FULL_LENGTH && guest === undefined) focusNext('guestCpf');
  }

  function handleCpfChange(raw: string): void {
    const masked = maskCpf(raw);
    form.setField('guestCpf', masked);
    if (isValidCpf(masked)) focusNext('notes');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void form.submit(isOrdering ? toOrderLines(draft) : []);
  }

  const dayHint = date === undefined ? undefined : `Funcionamento: ${describeOpenIntervals({ hours, date })}`;
  return (
    <div className="checkout-scrim" onClick={handleScrimClick}>
      <div className="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">Reservar mesa</h2>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body">
          <div className="checkout-stage">
            {result !== undefined ? (
              <div className="success-panel" role="status">
                <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
                  <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
                  <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
                </svg>
                <h3 tabIndex={-1}>Pedido de mesa enviado</h3>
                <p className="success-code"><Icon name="receipt" /><span>Código <strong>{result.code}</strong></span></p>
                <p className="portal-note">
                  <Icon name="utensils" />
                  <span>{date === undefined ? '' : `${formatFullDate(date)} às ${values.time}, ${values.people} ${values.people === 1 ? 'pessoa' : 'pessoas'}. `}A equipe confirma a mesa e o status aparece na sua Área do hóspede.{result.orderCode !== null ? ` Seus pratos (pedido ${result.orderCode}) são pagos no local.` : ''}</span>
                </p>
                <div className="checkout-actions">
                  <Link className="btn btn-primary" to="/conta" onClick={onClose}><Icon name="user" /><span>Acompanhar em Minha conta</span></Link>
                  <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>Concluir</span></button>
                </div>
              </div>
            ) : (
              <>
                <p className="portal-note"><Icon name="utensils" /><span>É um pedido de mesa: a equipe confirma, e você acompanha na Área do hóspede. Nenhum pagamento é feito aqui.</span></p>
                <form className="guest-form" noValidate onSubmit={handleSubmit}>
                  <div className="form-field">
                    <DateRangePicker id="tableDate" label="Dia" range={{ checkIn: date, checkOut: undefined }} isSingleDate isCompact
                      isDayClosed={(day) => isClosedOn({ hours, date: day })} onChange={(next) => handleDateChange(next.checkIn)} />
                    <span className="field-error" id="dateError" role="alert">{errors.date ?? ''}</span>
                    {dayHint !== undefined && <small className="field-hint"><Icon name="clock" />{dayHint}</small>}
                  </div>
                  <PortalField id="tableTime" label="Horário" icon="clock" error={errors.time}>
                    <SelectMenu id="tableTime" label="Horário" value={values.time} options={[{ id: '', label: date === undefined ? 'Escolha o dia primeiro' : 'Escolha o horário' }, ...slots.map((slot) => ({ id: slot, label: slot }))]} onChange={handleTimeChange} />
                  </PortalField>
                  <div className="form-field">
                    <span className="field-label" id="peopleLabel"><Icon name="users" />Pessoas</span>
                    <div className="people-stepper stepper" role="group" aria-labelledby="peopleLabel">
                      <button type="button" className="icon-button" aria-label="Menos pessoas" disabled={values.people <= 1} onClick={() => form.setField('people', values.people - 1)}><Icon name="minus" /></button>
                      <output className="stepper-count" id="people" aria-live="polite">{values.people}</output>
                      <button type="button" className="icon-button" aria-label="Mais pessoas" disabled={values.people >= MAXIMUM_TABLE_PEOPLE} onClick={() => form.setField('people', values.people + 1)}><Icon name="plus" /></button>
                    </div>
                    <span className="field-error" id="peopleError" role="alert">{errors.people ?? ''}</span>
                  </div>
                  <div className="form-field dish-toggle">
                    <button type="button" className="btn btn-ghost" aria-expanded={isOrdering} disabled={values.date === '' || values.time === ''} onClick={() => setIsOrdering((current) => !current)}>
                      <Icon name="utensils" /><span>{isOrdering ? 'Não quero pedir pratos agora' : 'Adiantar o pedido dos pratos'}</span>
                    </button>
                    {isOrdering && <DishPicker state={menu} draft={draft} onChange={setDraft} />}
                  </div>
                  <PortalField id="guestName" label="Nome" icon="user" error={errors.guestName}>
                    <input id="guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby="guestNameError" onChange={(event) => form.setField('guestName', event.target.value)} />
                  </PortalField>
                  <PortalField id="guestPhone" label="Telefone" icon="phone" error={errors.guestPhone}>
                    <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby="guestPhoneError" onChange={(event) => handlePhoneChange(event.target.value)} />
                  </PortalField>
                  {guest === undefined && (
                    <PortalField id="guestCpf" label="CPF" icon="lock" hint="para você acompanhar o pedido" error={errors.guestCpf}>
                      <input id="guestCpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={values.guestCpf} aria-invalid={errors.guestCpf !== undefined} aria-describedby="guestCpfError" onChange={(event) => handleCpfChange(event.target.value)} />
                    </PortalField>
                  )}
                  <PortalField id="notes" label="Mensagem" icon="message" hint="opcional" error={undefined}>
                    <textarea id="notes" rows={3} maxLength={1000} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
                  </PortalField>
                  <div className="form-field consent-field">
                    <label htmlFor="acceptsPrivacy">
                      <input id="acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} aria-describedby="acceptsPrivacyError" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
                      <span>Aceito que meus dados sejam usados só para tratar este pedido (LGPD)</span>
                    </label>
                    <span className="field-error" id="acceptsPrivacyError" role="alert">{errors.acceptsPrivacy ?? ''}</span>
                  </div>
                  {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
                  <div className="checkout-actions">
                    <button type="submit" className="btn btn-primary" aria-busy={form.isSubmitting} disabled={form.isSubmitting}>
                      <Icon name="check" />
                      <span>{form.isSubmitting ? 'Enviando…' : 'Reservar mesa'}</span>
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
