// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { replaceCompanions } from '@/api/reservationsApi';
import type { Companion, CompanionAgeGroup, CompanionInput } from '@/api/types';
import { AGE_GROUP_LABEL, describeChildAge } from '@/lib/companions';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';
import { Tooltip } from '@/ui/Tooltip';

type CompanionsDialogProps = { reservationId: string; guests: number; companions: readonly Companion[]; onClose: () => void; onSaved: () => void };
type Row = CompanionInput & { key: number };

const AGE_GROUP_OPTIONS: readonly SelectOption[] = (Object.keys(AGE_GROUP_LABEL) as CompanionAgeGroup[]).map((id) => ({ id, label: AGE_GROUP_LABEL[id] }));
const CHILD_AGE_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Não informada' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: describeChildAge(age) }))];

export function CompanionsDialog({ reservationId, guests, companions, onClose, onSaved }: CompanionsDialogProps): ReactNode {
  const toast = useToast();
  const maximum = guests - 1;
  const [nextKey, setNextKey] = useState(companions.length);
  const [rows, setRows] = useState<Row[]>(companions.map(({ id: _id, ...rest }, index) => ({ ...rest, key: index })));
  const [missingNames, setMissingNames] = useState<ReadonlySet<number>>(new Set());
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isFull = rows.length >= maximum;

  function patchRow(key: number, change: Partial<CompanionInput>): void {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
    if ('name' in change) setMissingNames((current) => new Set([...current].filter((missing) => missing !== key)));
  }

  function handleAdd(): void {
    setRows((current) => [...current, { key: nextKey, name: '', ageGroup: 'adult', childAge: null, dietaryNotes: '', notes: '' }]);
    setNextKey(nextKey + 1);
  }

  async function handleSave(): Promise<void> {
    const missing = new Set(rows.filter((row) => row.name.trim().length < 2).map((row) => row.key));
    setMissingNames(missing);
    if (missing.size > 0) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      await replaceCompanions(reservationId, rows.map(({ key: _key, ...rest }) => ({ ...rest, name: rest.name.trim() })));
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
      <p className="muted">{rows.length} de {maximum} vagas usadas. Quem reserva já conta como uma das {guests} pessoas.</p>
      <ul className="companion-edit-list">
        {rows.map((row, index) => (
          <li key={row.key} className="companion-edit-row">
            <div className="companion-edit-head">
              <strong>Acompanhante {index + 1}</strong>
              <Tooltip text="Remover"><button type="button" className="icon-btn" aria-label={`Remover acompanhante ${index + 1}`} onClick={() => setRows((current) => current.filter((candidate) => candidate.key !== row.key))}><Icon name="trash" /></button></Tooltip>
            </div>
            <div className="form-grid">
              <div className="is-wide">
                <Field label="Nome" error={missingNames.has(row.key) ? 'Informe o nome.' : undefined}>
                  {(props) => <input {...props} value={row.name} maxLength={120} onChange={(event) => patchRow(row.key, { name: event.target.value })} />}
                </Field>
              </div>
              <Field label="Faixa etária">
                {(props) => <SelectMenu id={props.id} label="Faixa etária" value={row.ageGroup} options={AGE_GROUP_OPTIONS} onChange={(value) => patchRow(row.key, { ageGroup: value as CompanionAgeGroup, childAge: null })} />}
              </Field>
              {row.ageGroup === 'child' ? (
                <Field label="Idade da criança">
                  {(props) => <SelectMenu id={props.id} label="Idade da criança" value={row.childAge === null ? '' : String(row.childAge)} options={CHILD_AGE_OPTIONS} onChange={(value) => patchRow(row.key, { childAge: value === '' ? null : Number(value) })} />}
                </Field>
              ) : null}
              <Field label="Restrição alimentar (opcional)">
                {(props) => <input {...props} value={row.dietaryNotes} maxLength={200} onChange={(event) => patchRow(row.key, { dietaryNotes: event.target.value })} />}
              </Field>
              <Field label="Observação (opcional)">
                {(props) => <input {...props} value={row.notes} maxLength={300} onChange={(event) => patchRow(row.key, { notes: event.target.value })} />}
              </Field>
            </div>
          </li>
        ))}
      </ul>
      {rows.length === 0 ? <p className="muted">Nenhum acompanhante na lista.</p> : null}
      <button type="button" className="btn btn-secondary" disabled={isFull} onClick={handleAdd}><Icon name="plus" />Adicionar acompanhante</button>
      {isFull ? <p className="muted companion-full">{maximum === 0 ? 'Esta reserva é para uma pessoa só.' : 'Lista cheia: aumente o número de pessoas da reserva para incluir mais.'}</p> : null}
      {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
