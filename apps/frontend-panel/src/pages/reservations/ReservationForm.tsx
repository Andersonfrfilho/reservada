// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import { createReservation, updateReservation } from '@/api/reservationsApi';
import type { Reservation, ReservationInput } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { todayIsoDate } from '@/lib/format';
import { KIND_LABEL } from '@/lib/labels';
import { DateRangePicker } from '@/ui/dateRange/DateRangePicker';
import { parseIso, toIso } from '@/ui/dateRange/dateHelpers';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

type ReservationFormProps = { reservation?: Reservation; onClose: () => void; onSaved: (saved: Reservation) => void };
type FormErrors = Partial<Record<'guestName' | 'guestPhone' | 'guestEmail' | 'checkIn' | 'checkOut' | 'guests', string>>;

function validate(values: ReservationInput): FormErrors {
  const errors: FormErrors = {};
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe o nome do hóspede.';
  if (values.guestPhone.replace(/\D/g, '').length < 10) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.guestEmail && !/^\S+@\S+\.\S+$/.test(values.guestEmail)) errors.guestEmail = 'E-mail inválido.';
  if (!values.checkIn) errors.checkIn = 'Informe a data.';
  if (values.kind === 'lodging' && !values.checkOut) errors.checkOut = 'Informe a data de saída.';
  if (values.checkOut && values.checkIn && values.checkOut < values.checkIn) errors.checkOut = 'A saída não pode ser antes da entrada.';
  if (!Number.isInteger(values.guests) || values.guests < 1) errors.guests = 'Informe ao menos 1 pessoa.';
  return errors;
}

export function ReservationForm({ reservation, onClose, onSaved }: ReservationFormProps): ReactNode {
  const toast = useToast();
  const packages = useResource(listPackages, []);
  const [values, setValues] = useState<ReservationInput>({
    kind: (reservation?.kind === 'restaurant' ? 'lodging' : reservation?.kind) ?? 'lodging', packageId: reservation?.packageId ?? null, guestName: reservation?.guestName ?? '',
    guestPhone: reservation?.guestPhone ?? '', guestEmail: reservation?.guestEmail ?? null, checkIn: reservation?.checkIn ?? todayIsoDate(),
    checkOut: reservation?.checkOut ?? null, guests: reservation?.guests ?? 2, notes: reservation?.notes ?? '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const allPackages = packages.data ?? [];
  const packageOptions: SelectOption[] = [
    { id: '', label: 'Sem pacote definido' },
    ...allPackages.filter((item) => item.category === 'lodging').map((item) => ({ id: item.id, label: item.name, group: 'Hospedagem' })),
    ...allPackages.filter((item) => item.category !== 'lodging').map((item) => ({ id: item.id, label: item.name, group: 'Eventos' })),
  ];

  function handlePackageChange(packageId: string): void {
    const chosen = allPackages.find((item) => item.id === packageId);
    patch(chosen ? { packageId, kind: chosen.category === 'lodging' ? 'lodging' : 'event' } : { packageId: null });
  }

  function patch(change: Partial<ReservationInput>): void {
    setValues((current) => ({ ...current, ...change }));
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      const saved = reservation ? await updateReservation(reservation.id, values) : await createReservation(values);
      toast.success(reservation ? 'Reserva atualizada.' : 'Reserva criada.');
      onSaved(saved);
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={reservation ? `Editar reserva ${reservation.code}` : 'Nova reserva'} onClose={onClose} isWide>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="form-grid">
          <Field label="Tipo">
            {(props) => (
              <SelectMenu id={props.id} label="Tipo" value={values.kind} onChange={(kind) => patch({ kind: kind as ReservationInput['kind'], packageId: null })}
                options={Object.entries(KIND_LABEL).map(([id, label]) => ({ id, label }))} />
            )}
          </Field>
          <Field label="Pacote (opcional)">
            {(props) => <SelectMenu id={props.id} label="Pacote" value={values.packageId ?? ''} options={packageOptions} onChange={handlePackageChange} />}
          </Field>
          <Field label="Nome do hóspede" error={errors.guestName}>
            {(props) => <input {...props} value={values.guestName} onChange={(event) => patch({ guestName: event.target.value })} />}
          </Field>
          <Field label="Telefone (com DDD)" error={errors.guestPhone}>
            {(props) => <input {...props} inputMode="tel" value={values.guestPhone} onChange={(event) => patch({ guestPhone: event.target.value })} />}
          </Field>
          <Field label="E-mail (opcional)" error={errors.guestEmail}>
            {(props) => <input {...props} type="email" value={values.guestEmail ?? ''} onChange={(event) => patch({ guestEmail: event.target.value || null })} />}
          </Field>
          <Field label="Número de pessoas" error={errors.guests}>
            {(props) => <input {...props} type="number" min={1} value={values.guests} onChange={(event) => patch({ guests: Number(event.target.value) })} />}
          </Field>
          <div className="is-wide">
            <Field label={values.kind === 'lodging' ? 'Datas de entrada e saída' : 'Data do evento'} error={errors.checkIn ?? errors.checkOut}>
              {(props) => (
                <DateRangePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} isCheckOutOptional={values.kind !== 'lodging'}
                  range={{ checkIn: parseIso(values.checkIn), checkOut: values.checkOut ? parseIso(values.checkOut) : undefined }}
                  onChange={(next) => patch({ checkIn: next.checkIn ? toIso(next.checkIn) : '', checkOut: next.checkOut ? toIso(next.checkOut) : null })} />
              )}
            </Field>
          </div>
          <div className="is-wide">
            <Field label="Observações">
              {(props) => <textarea {...props} value={values.notes} onChange={(event) => patch({ notes: event.target.value })} />}
            </Field>
          </div>
        </div>
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar reserva'}</button>
        </div>
      </form>
    </Modal>
  );
}
