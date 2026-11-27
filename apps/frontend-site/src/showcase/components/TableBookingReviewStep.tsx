// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import type { TableBookingForm } from '../../hooks/useTableBookingForm';
import { describePartyDraft } from '../../lib/party';
import { formatFullDate, parseIso } from '../stayDates';
import type { DraftLine } from './DishPicker';
import { Icon } from './Icon';
import { OrderSummary } from './OrderSummary';
import type { TableBookingStep } from './TableBookingProgress';
import { PrivacyPolicyNote } from '../../legal/PrivacyPolicyNote';

type TableBookingReviewStepProps = {
  readonly form: TableBookingForm;
  readonly lines: readonly DraftLine[];
  readonly totalCents: number;
  readonly onEdit: (step: TableBookingStep) => void;
};

// Step 3: everything that will be sent, with a shortcut back to the step that owns each block.
export function TableBookingReviewStep({ form, lines, totalCents, onEdit }: TableBookingReviewStepProps): ReactNode {
  const { guest } = useGuest();
  const { values, errors } = form;
  const date = parseIso(values.date);
  return (
    <div className="review-step">
      <section className="review-block" aria-labelledby="reviewTableTitle">
        <header><h4 id="reviewTableTitle"><Icon name="utensils" />Mesa</h4><button type="button" className="btn btn-ghost" onClick={() => onEdit('table')}><Icon name="edit" /><span>Alterar</span></button></header>
        <dl>
          <div><dt>Dia</dt><dd>{date === undefined ? '' : formatFullDate(date)}</dd></div>
          <div><dt>Horário</dt><dd>{values.time}</dd></div>
          <div><dt>Pessoas</dt><dd>{describePartyDraft(form.partyState.party)}</dd></div>
          <div><dt>Nome</dt><dd>{values.guestName.trim()}</dd></div>
          <div><dt>Telefone</dt><dd>{values.guestPhone}</dd></div>
          {values.guestEmail.trim() !== '' && <div><dt>E-mail</dt><dd>{values.guestEmail.trim()}</dd></div>}
          {guest === undefined && <div><dt>CPF</dt><dd>{values.guestCpf}</dd></div>}
          {values.notes.trim() !== '' && <div className="is-wide"><dt>Mensagem</dt><dd>{values.notes.trim()}</dd></div>}
        </dl>
      </section>
      <section className="review-block" aria-labelledby="reviewDishesTitle">
        <header><h4 id="reviewDishesTitle"><Icon name="receipt" />Pratos</h4><button type="button" className="btn btn-ghost" onClick={() => onEdit('dishes')}><Icon name="edit" /><span>{lines.length === 0 ? 'Adicionar' : 'Alterar'}</span></button></header>
        <OrderSummary lines={lines} totalCents={totalCents} />
      </section>
      <div className="form-field consent-field">
        <label htmlFor="acceptsPrivacy">
          <input id="acceptsPrivacy" type="checkbox" checked={values.acceptsPrivacy} aria-invalid={errors.acceptsPrivacy !== undefined} aria-describedby="acceptsPrivacyError" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
          <span>Aceito que meus dados sejam usados só para tratar este pedido (LGPD)</span>
        </label>
        <PrivacyPolicyNote />
        <span className="field-error" id="acceptsPrivacyError" role="alert">{errors.acceptsPrivacy ?? ''}</span>
      </div>
      {form.submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{form.submitError}</span></p>}
    </div>
  );
}
