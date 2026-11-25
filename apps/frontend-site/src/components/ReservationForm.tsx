// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { SiteData } from '../api/types';
import { useGuest } from '../context/GuestContext';
import { useReservationForm } from '../hooks/useReservationForm';
import { ContactFields } from './ContactFields';
import { FormField } from './FormField';
import { KindToggle } from './KindToggle';
import { PackagePicker } from './PackagePicker';
import { ReservationSuccess } from './ReservationSuccess';
import { TripFields } from './TripFields';

export function ReservationForm({ site }: { site: SiteData }): ReactNode {
  const { guest } = useGuest();
  const form = useReservationForm();
  const { values, errors } = form;
  const packages = site.packages[values.kind];

  if (form.confirmationCode !== undefined) {
    return <ReservationSuccess code={form.confirmationCode} isGuestLoggedIn={guest !== undefined} onNewRequest={form.reset} />;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void form.submit();
  }

  return (
    <form className="card reservation-form" onSubmit={handleSubmit} noValidate>
      <h2>Pedido de reserva</h2>
      <p className="form-intro">
        Este é um <strong>pedido</strong> (pré-reserva): nossa equipe confirma pelo WhatsApp. Nenhum pagamento é feito aqui.
      </p>
      {guest !== undefined ? (
        <p className="notice notice-info">Você está logado como {guest.name}. Este pedido vai aparecer em “Minhas reservas”.</p>
      ) : (
        <p className="notice">
          Quer acompanhar o pedido? <Link to={{ pathname: '/conta', search: window.location.search }}>Criar conta para acompanhar</Link>
        </p>
      )}
      <KindToggle value={values.kind} onChange={form.setKind} />
      <PackagePicker packages={packages} value={values.packageId} onChange={(id) => form.setField('packageId', id)} />
      <TripFields values={values} errors={errors} onChange={form.setField} />
      <ContactFields values={values} errors={errors} onChange={form.setField} />
      <FormField id="notes" label="Observações (opcional)">
        {(describedBy) => (
          <textarea id="notes" rows={3} maxLength={1000} value={values.notes} aria-describedby={describedBy} onChange={(event) => form.setField('notes', event.target.value)} />
        )}
      </FormField>
      <div className={errors.acceptsPrivacy === undefined ? 'consent' : 'consent has-error'}>
        <label>
          <input type="checkbox" required checked={values.acceptsPrivacy} aria-describedby="privacy-note" onChange={(event) => form.setField('acceptsPrivacy', event.target.checked)} />
          <span>Li e aceito que meus dados sejam usados só para tratar este pedido de reserva</span>
        </label>
        {errors.acceptsPrivacy !== undefined && <p className="field-error">{errors.acceptsPrivacy}</p>}
        <p id="privacy-note" className="field-hint">
          Seus dados (nome, contato e datas) são usados apenas para atender este pedido de reserva e não são compartilhados para outros fins, conforme a LGPD.
        </p>
      </div>
      {form.submitError !== undefined && <p className="notice notice-error" role="alert">{form.submitError}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={form.isSubmitting}>
        {form.isSubmitting ? 'Enviando…' : 'Enviar pedido de reserva'}
      </button>
    </form>
  );
}
