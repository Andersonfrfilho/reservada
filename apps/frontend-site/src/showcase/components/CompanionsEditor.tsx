// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { formatCompanionDocumentInput, normalizePersonName } from '../../lib/brazilianDocuments';
import { createEmptyDraft, type CompanionDraft, type CompanionDraftErrors } from '../../lib/companionDrafts';
import { maskPhone } from '../../lib/phoneMask';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu, type SelectOption } from './SelectMenu';

const AGE_GROUP_OPTIONS: readonly SelectOption[] = [{ id: 'adult', label: 'Adulto' }, { id: 'child', label: 'Criança' }];
const CHILD_AGE_OPTIONS: readonly SelectOption[] = [
  { id: '', label: 'Idade' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: age === 0 ? 'Menos de 1 ano' : age === 1 ? '1 ano' : `${age} anos` })),
];

type CompanionsEditorProps = {
  readonly drafts: readonly CompanionDraft[];
  readonly errors: Readonly<Record<number, CompanionDraftErrors>>;
  readonly maximum: number;
  readonly isCompany: boolean;
  readonly nextKey: number;
  readonly onChange: (drafts: readonly CompanionDraft[]) => void;
};

// The list of people who come along: name, adult or child (+ age), diet and note; a company booking also asks the document and, of adults, a mobile.
export function CompanionsEditor({ drafts, errors, maximum, isCompany, nextKey, onChange }: CompanionsEditorProps): ReactNode {
  const isFull = drafts.length >= maximum;

  function patch(key: number, change: Partial<CompanionDraft>): void {
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)));
  }

  function renderDocument(draft: CompanionDraft): ReactNode {
    const id = `companion-${draft.key}-document`;
    const label = draft.ageGroup === 'child' ? 'Documento (CPF ou RG)' : 'Documento (CPF ou RG)';
    if (draft.storedDocumentMasked !== null && !draft.isReplacingDocument) {
      return (
        <PortalField id={id} label={label} icon="shield" hint="guardado: só o final aparece" error={undefined}>
          <span className="document-stored">
            <input id={id} value={draft.storedDocumentMasked} readOnly />
            <button type="button" className="btn btn-secondary" onClick={() => patch(draft.key, { isReplacingDocument: true, document: '' })}>Trocar</button>
          </span>
        </PortalField>
      );
    }
    return (
      <PortalField id={id} label={label} icon="shield" error={errors[draft.key]?.document}>
        <input id={id} autoComplete="off" spellCheck={false} maxLength={30} value={draft.document} aria-invalid={errors[draft.key]?.document !== undefined} aria-describedby={`${id}Error`}
          onChange={(event) => patch(draft.key, { document: formatCompanionDocumentInput(event.target.value) })} />
      </PortalField>
    );
  }

  return (
    <div className="companions-editor">
      <ul className="companion-edit-list">
        {drafts.map((draft, index) => {
          const base = `companion-${draft.key}`;
          const found = errors[draft.key];
          return (
            <li key={draft.key} className="companion-edit-row">
              <div className="companion-edit-head">
                <strong>Acompanhante {index + 1}</strong>
                <button type="button" className="icon-button" aria-label={`Remover acompanhante ${index + 1}`} onClick={() => onChange(drafts.filter((candidate) => candidate.key !== draft.key))}><Icon name="x" /></button>
              </div>
              <div className="guest-form companion-fields">
                <PortalField id={`${base}-name`} label="Nome" icon="user" error={found?.name}>
                  <input id={`${base}-name`} autoComplete="off" maxLength={120} value={draft.name} aria-invalid={found?.name !== undefined} aria-describedby={`${base}-nameError`}
                    onBlur={() => patch(draft.key, { name: normalizePersonName(draft.name) })} onChange={(event) => patch(draft.key, { name: event.target.value })} />
                </PortalField>
                <div className="companion-pair">
                  <PortalField id={`${base}-group`} label="Faixa etária" icon="users" error={undefined}>
                    <SelectMenu id={`${base}-group`} label="Faixa etária" value={draft.ageGroup} options={AGE_GROUP_OPTIONS}
                      onChange={(value) => patch(draft.key, { ageGroup: value === 'child' ? 'child' : 'adult', childAge: '' })} />
                  </PortalField>
                  {draft.ageGroup === 'child' ? (
                    <PortalField id={`${base}-age`} label="Idade da criança" icon="baby" error={found?.childAge}>
                      <SelectMenu id={`${base}-age`} label="Idade da criança" value={draft.childAge} options={CHILD_AGE_OPTIONS} onChange={(value) => patch(draft.key, { childAge: value })} />
                    </PortalField>
                  ) : null}
                </div>
                {isCompany ? renderDocument(draft) : null}
                {isCompany && draft.ageGroup === 'adult' ? (
                  <PortalField id={`${base}-phone`} label="Celular" icon="phone" error={found?.phone}>
                    <input id={`${base}-phone`} type="tel" inputMode="tel" autoComplete="off" placeholder="(00) 99999-9999" value={draft.phone} aria-invalid={found?.phone !== undefined} aria-describedby={`${base}-phoneError`}
                      onChange={(event) => patch(draft.key, { phone: maskPhone(event.target.value) })} />
                  </PortalField>
                ) : null}
                <PortalField id={`${base}-diet`} label="Restrição alimentar" icon="utensils" hint="opcional" error={undefined}>
                  <input id={`${base}-diet`} maxLength={200} value={draft.dietaryNotes} onChange={(event) => patch(draft.key, { dietaryNotes: event.target.value })} />
                </PortalField>
                <PortalField id={`${base}-notes`} label="Observação" icon="message" hint="opcional" error={undefined}>
                  <input id={`${base}-notes`} maxLength={300} value={draft.notes} onChange={(event) => patch(draft.key, { notes: event.target.value })} />
                </PortalField>
              </div>
            </li>
          );
        })}
      </ul>
      {drafts.length === 0 ? <p className="booking-hint">Ninguém na lista ainda.</p> : null}
      <button type="button" className="btn btn-secondary" disabled={isFull} onClick={() => onChange([...drafts, createEmptyDraft(nextKey)])}><Icon name="plus" /><span>Adicionar pessoa</span></button>
      {isFull ? <p className="booking-hint">{maximum === 0 ? 'Esta reserva é para uma pessoa só.' : `Lista completa: com ${maximum + 1} pessoas, você mais ${maximum}.`}</p> : null}
    </div>
  );
}
