// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { replaceCompanions } from '@/api/reservationsApi';
import type { Companion, Reservation } from '@/api/types';
import { buildRows, toInputs, toRow, validateRows, type CompanionRow, type RowErrors } from '@/lib/companionRows';
import { describePartyDraft, partyFromReservation } from '@/lib/party';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

import { CompanionsAccordion } from './CompanionsAccordion';

type CompanionsDialogProps = { reservation: Pick<Reservation, 'id' | 'adults' | 'children' | 'childrenAges' | 'checkIn'>; isCompany: boolean; companions: readonly Companion[]; onClose: () => void; onSaved: () => void };

// The people besides the booker, one collapsible section per place of the reservation (adults − 1 and each child).
export function CompanionsDialog({ reservation, isCompany, companions, onClose, onSaved }: CompanionsDialogProps): ReactNode {
  const toast = useToast();
  const party = useMemo(() => partyFromReservation(reservation), [reservation]);
  const [typed, setTyped] = useState<readonly CompanionRow[]>(() => companions.map(toRow));
  const rows = useMemo(() => buildRows({ party, current: typed }), [party, typed]);
  const [errors, setErrors] = useState<Readonly<Record<number, RowErrors>>>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  function handleChange(next: readonly CompanionRow[]): void {
    setTyped(next);
    setErrors({});
  }

  async function handleSave(): Promise<void> {
    const found = validateRows({ rows, isCompany });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      await replaceCompanions(reservation.id, toInputs({ rows, isCompany }));
      toast.success('Acompanhantes salvos.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title="Acompanhantes" onClose={onClose} isWide>
      <p className="muted"><Icon name="users" /> {describePartyDraft(party)}. Para mudar quantos são, edite a reserva.</p>
      <CompanionsAccordion rows={rows} checkIn={reservation.checkIn} errors={errors} isCompany={isCompany} onChange={handleChange} />
      {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
