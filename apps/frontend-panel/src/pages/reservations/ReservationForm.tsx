// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';

import { listAddons } from '@/api/addonsApi';
import { listPackages } from '@/api/catalogApi';
import { fetchCompanySwitches } from '@/api/companySwitchesApi';
import { loadPackageRules } from '@/api/packageRulesApi';
import { errorMessage } from '@/api/http';
import { createReservation, replaceCompanions, updateReservation } from '@/api/reservationsApi';
import type { Companion, Reservation, ReservationInput } from '@/api/types';
import { getReservation } from '@/api/reservationsApi';
import type { WelcomeBody } from '@/lib/welcome';
import { useResource } from '@/hooks/useResource';
import { buildRows, toInputs, toRow, validateRows, type CompanionRow, type RowErrors } from '@/lib/companionRows';
import { todayIsoDate } from '@/lib/format';
import { KIND_LABEL } from '@/lib/labels';
import { EMPTY_WELCOME, toWelcomeBody, validateWelcome, welcomeFromBody, type WelcomeDraft, type WelcomeErrors } from '@/lib/welcome';
import { DEFAULT_PARTY, partyFromReservation, toPartyBody, validateParty, type PartyDraft, type PartyErrors } from '@/lib/party';
import { hasAutomaticProfiles, quoteProfile } from '../../../../api/src/shared/booking/packageBookingRules';
import { DateRangePicker } from '@/ui/dateRange/DateRangePicker';
import { parseIso, toIso } from '@/ui/dateRange/dateHelpers';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { CompanionsAccordion } from './CompanionsAccordion';
import { PartyFields } from './PartyFields';
import { ProfileChoice } from './ProfileChoice';
import { AddonsSection } from './AddonsSection';
import { WelcomeSection } from './WelcomeSection';

type ReservationFormProps = { reservation?: Reservation; onClose: () => void; onSaved: (saved: Reservation) => void };
type FormErrors = Partial<Record<'guestName' | 'guestPhone' | 'guestEmail' | 'checkIn' | 'checkOut', string>>;
type FormValues = Omit<ReservationInput, 'adults' | 'children' | 'childrenAges' | 'childrenMonths' | 'cribsNeeded' | keyof WelcomeBody>;

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe o nome do hóspede.';
  if (values.guestPhone.replace(/\D/g, '').length < 10) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.guestEmail && !/^\S+@\S+\.\S+$/.test(values.guestEmail)) errors.guestEmail = 'E-mail inválido.';
  if (!values.checkIn) errors.checkIn = 'Informe a data.';
  if (values.kind === 'lodging' && !values.checkOut) errors.checkOut = 'Informe a data de saída.';
  if (values.checkOut && values.checkIn && values.checkOut < values.checkIn) errors.checkOut = 'A saída não pode ser antes da entrada.';
  return errors;
}

export function ReservationForm({ reservation, onClose, onSaved }: ReservationFormProps): ReactNode {
  const toast = useToast();
  const packages = useResource(listPackages, []);
  const rules = useResource(loadPackageRules, []);
  const addons = useResource(listAddons, []);
  const switches = useResource(fetchCompanySwitches, []);
  const detail = useResource(async () => (reservation ? getReservation(reservation.id) : undefined), [reservation?.id]);
  const [values, setValues] = useState<FormValues>({
    kind: (reservation?.kind === 'restaurant' ? 'lodging' : reservation?.kind) ?? 'lodging', packageId: reservation?.packageId ?? null, guestName: reservation?.guestName ?? '',
    guestPhone: reservation?.guestPhone ?? '', guestEmail: reservation?.guestEmail ?? null, checkIn: reservation?.checkIn ?? todayIsoDate(),
    checkOut: reservation?.checkOut ?? null, notes: reservation?.notes ?? '',
  });
  const [party, setParty] = useState<PartyDraft>(reservation ? partyFromReservation(reservation) : DEFAULT_PARTY);
  const [welcome, setWelcome] = useState<WelcomeDraft | undefined>(undefined);
  const [welcomeErrors, setWelcomeErrors] = useState<WelcomeErrors>({});
  // A stored surprise lives in the detail; until it arrives (or when it is a new reservation) the draft is the typed one or empty.
  const effectiveWelcome: WelcomeDraft = welcome ?? (detail.data ? welcomeFromBody(detail.data.welcome) : EMPTY_WELCOME);
  const chosenPricing = rules.data?.packages.find((item) => item.id === values.packageId)?.details.pricing;
  const automaticPricing = chosenPricing && hasAutomaticProfiles(chosenPricing) ? chosenPricing : undefined;
  const [typedPet, setTypedPet] = useState<boolean | undefined>(undefined);
  // An edited reservation starts with the pet the stored profile implies; a new one without.
  const storedPet = automaticPricing?.profiles.find((profile) => profile.label === reservation?.priceOptionLabel)?.match?.requiresPet === true;
  const hasPet = typedPet ?? storedPet;
  const [partyErrors, setPartyErrors] = useState<PartyErrors>({});
  const [typedRows, setTypedRows] = useState<readonly CompanionRow[] | undefined>(undefined);
  const [rowErrors, setRowErrors] = useState<Readonly<Record<number, RowErrors>>>({});
  const savedCompanions: readonly Companion[] = detail.data?.companions ?? [];
  const rows = useMemo(() => buildRows({ party, current: typedRows ?? savedCompanions.map(toRow) }), [party, typedRows, savedCompanions]);
  const isCompany = reservation?.billingKind === 'company';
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

  function patch(change: Partial<FormValues>): void {
    setValues((current) => ({ ...current, ...change }));
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found = validate(values);
    const foundParty = validateParty({ party });
    const foundRows = validateRows({ rows, isCompany });
    const foundWelcome = validateWelcome(effectiveWelcome);
    setWelcomeErrors(foundWelcome);
    setErrors(found);
    setPartyErrors(foundParty);
    setRowErrors(foundRows);
    if (automaticPricing && !quoteProfile({ pricing: automaticPricing, party: { adults: party.adults, children: party.children, hasPet } })) return;
    if (Object.keys(found).length > 0 || Object.keys(foundParty).length > 0 || Object.keys(foundRows).length > 0 || Object.keys(foundWelcome).length > 0) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      const body = { ...values, ...toPartyBody(party), ...(automaticPricing ? { hasPet } : {}), ...(reservation && welcome === undefined ? {} : toWelcomeBody(effectiveWelcome)) };
      const companions = toInputs({ rows, isCompany });
      let saved: Reservation;
      if (reservation) {
        saved = await updateReservation(reservation.id, body);
        if (typedRows !== undefined) await replaceCompanions(reservation.id, companions);
      } else {
        saved = await createReservation({ ...body, companions });
      }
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
          <Field label="E-mail (opcional)" hint="Com e-mail, o hóspede recebe a confirmação e o convite para criar a conta e ver a reserva." error={errors.guestEmail}>
            {(props) => <input {...props} type="email" value={values.guestEmail ?? ''} onChange={(event) => patch({ guestEmail: event.target.value || null })} />}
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
          <div className="is-wide"><PartyFields party={party} errors={partyErrors} onChange={(next) => { setParty(next); setPartyErrors({}); }} /></div>
          {automaticPricing ? <div className="is-wide"><ProfileChoice pricing={automaticPricing} adults={party.adults} children={party.children} hasPet={hasPet} onPetChange={setTypedPet} /></div> : null}
          <div className="is-wide"><CompanionsAccordion rows={rows} months={party.months} checkIn={values.checkIn} errors={rowErrors} isCompany={isCompany} onChange={(next) => { setTypedRows(next); setRowErrors({}); }} /></div>
          {switches.data?.isWelcomeSurpriseEnabled === false ? null : <div className="is-wide"><WelcomeSection welcome={effectiveWelcome} errors={welcomeErrors} onChange={(next) => { setWelcome(next); setWelcomeErrors({}); }} /></div>}
          <div className="is-wide"><AddonsSection addons={addons.data ?? []} welcome={effectiveWelcome} kind={values.kind} packageId={values.packageId} onChange={(next) => { setWelcome(next); setWelcomeErrors({}); }} /></div>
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
