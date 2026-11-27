// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { replaceCompanions } from '@/api/reservationsApi';
import type { Companion, CompanionAgeGroup, CompanionInput } from '@/api/types';
import { formatCompanionDocumentInput, isBrazilianMobilePhone, normalizePersonName, parseCompanionDocument } from '@/lib/brazilianDocuments';
import { AGE_GROUP_LABEL, describeChildAge } from '@/lib/companions';
import { maskPhone, stripCountryCode } from '@/lib/phoneMask';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';
import { Tooltip } from '@/ui/Tooltip';

type CompanionsDialogProps = { reservationId: string; guests: number; isCompany: boolean; companions: readonly Companion[]; onClose: () => void; onSaved: () => void };
type Row = {
  key: number; id?: string; name: string; ageGroup: CompanionAgeGroup; childAge: number | null; dietaryNotes: string; notes: string;
  // Stored document (only masked) and what the person types to replace it, or to fill it when there is none.
  storedDocumentMasked: string | null; document: string; isReplacingDocument: boolean; phone: string;
};
type RowErrors = { name?: string; document?: string; phone?: string };

const AGE_GROUP_OPTIONS: readonly SelectOption[] = (Object.keys(AGE_GROUP_LABEL) as CompanionAgeGroup[]).map((id) => ({ id, label: AGE_GROUP_LABEL[id] }));
const CHILD_AGE_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Não informada' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: describeChildAge(age) }))];

function toRow(companion: Companion, key: number): Row {
  return {
    key, id: companion.id, name: companion.name, ageGroup: companion.ageGroup, childAge: companion.childAge, dietaryNotes: companion.dietaryNotes, notes: companion.notes,
    storedDocumentMasked: companion.documentMasked, document: '', isReplacingDocument: false, phone: companion.phone ? maskPhone(stripCountryCode(companion.phone)) : '',
  };
}

function validateRow(params: { row: Row; isCompany: boolean }): RowErrors {
  const { row } = params;
  const errors: RowErrors = {};
  if (row.name.trim().length < 2) errors.name = 'Informe o nome.';
  if (!params.isCompany) return errors;
  if (row.storedDocumentMasked === null || row.isReplacingDocument) {
    const parsed = row.document.trim() === '' ? 'Informe o documento (CPF ou RG).' : parseCompanionDocument(row.document);
    if (typeof parsed === 'string') errors.document = parsed;
  }
  if (row.ageGroup === 'adult' && !isBrazilianMobilePhone(row.phone)) errors.phone = 'Informe um celular com DDD.';
  return errors;
}

function toInput(params: { row: Row; isCompany: boolean }): CompanionInput {
  const { row } = params;
  const base = { name: normalizePersonName(row.name), ageGroup: row.ageGroup, childAge: row.childAge, dietaryNotes: row.dietaryNotes, notes: row.notes };
  if (!params.isCompany) return base;
  const hasNewDocument = row.storedDocumentMasked === null || row.isReplacingDocument;
  return { ...base, ...(row.id ? { id: row.id } : {}), ...(hasNewDocument ? { document: row.document } : {}), ...(row.ageGroup === 'adult' ? { phone: row.phone } : {}) };
}

export function CompanionsDialog({ reservationId, guests, isCompany, companions, onClose, onSaved }: CompanionsDialogProps): ReactNode {
  const toast = useToast();
  const maximum = guests - 1;
  const [nextKey, setNextKey] = useState(companions.length);
  const [rows, setRows] = useState<Row[]>(companions.map(toRow));
  const [errors, setErrors] = useState<Readonly<Record<number, RowErrors>>>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isFull = rows.length >= maximum;

  function patchRow(key: number, change: Partial<Row>): void {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
    setErrors((current) => ({ ...current, [key]: {} }));
  }

  function handleAdd(): void {
    setRows((current) => [...current, { key: nextKey, name: '', ageGroup: 'adult', childAge: null, dietaryNotes: '', notes: '', storedDocumentMasked: null, document: '', isReplacingDocument: false, phone: '' }]);
    setNextKey(nextKey + 1);
  }

  async function handleSave(): Promise<void> {
    const found = Object.fromEntries(rows.map((row) => [row.key, validateRow({ row, isCompany })]));
    setErrors(found);
    if (Object.values(found).some((rowErrors) => Object.keys(rowErrors).length > 0)) return;
    setIsSaving(true);
    setApiError(undefined);
    try {
      await replaceCompanions(reservationId, rows.map((row) => toInput({ row, isCompany })));
      toast.success('Acompanhantes salvos.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  function renderDocumentField(row: Row): ReactNode {
    const label = row.ageGroup === 'child' ? 'Documento da criança (CPF ou RG)' : 'Documento (CPF ou RG)';
    if (row.storedDocumentMasked !== null && !row.isReplacingDocument) {
      return (
        <Field label={label} hint="Guardado: só os últimos números aparecem.">
          {(props) => (
            <span className="document-stored">
              <input {...props} value={row.storedDocumentMasked ?? ''} readOnly />
              <button type="button" className="btn btn-secondary btn-small" onClick={() => patchRow(row.key, { isReplacingDocument: true, document: '' })}>Trocar</button>
            </span>
          )}
        </Field>
      );
    }
    return (
      <Field label={label} error={errors[row.key]?.document}>
        {(props) => <input {...props} value={row.document} maxLength={30} autoComplete="off" spellCheck={false} onChange={(event) => patchRow(row.key, { document: formatCompanionDocumentInput(event.target.value) })} />}
      </Field>
    );
  }

  return (
    <Modal title="Acompanhantes" onClose={onClose} isWide>
      <p className="muted">{rows.length} de {maximum} vagas usadas. Quem reserva já conta como uma das {guests} pessoas.</p>
      {isCompany ? <p className="muted">Reserva em nome de empresa: cada acompanhante precisa de documento (crianças também) e os adultos de celular.</p> : null}
      <ul className="companion-edit-list">
        {rows.map((row, index) => (
          <li key={row.key} className="companion-edit-row">
            <div className="companion-edit-head">
              <strong>Acompanhante {index + 1}</strong>
              <Tooltip text="Remover"><button type="button" className="icon-btn" aria-label={`Remover acompanhante ${index + 1}`} onClick={() => setRows((current) => current.filter((candidate) => candidate.key !== row.key))}><Icon name="trash" /></button></Tooltip>
            </div>
            <div className="form-grid">
              <div className="is-wide">
                <Field label="Nome" error={errors[row.key]?.name}>
                  {(props) => <input {...props} value={row.name} maxLength={120} onBlur={() => patchRow(row.key, { name: normalizePersonName(row.name) })} onChange={(event) => patchRow(row.key, { name: event.target.value })} />}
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
              {isCompany ? renderDocumentField(row) : null}
              {isCompany && row.ageGroup === 'adult' ? (
                <Field label="Celular" error={errors[row.key]?.phone}>
                  {(props) => <input {...props} type="tel" inputMode="tel" placeholder="(00) 00000-0000" maxLength={15} autoComplete="off" value={row.phone} onChange={(event) => patchRow(row.key, { phone: maskPhone(event.target.value) })} />}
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
