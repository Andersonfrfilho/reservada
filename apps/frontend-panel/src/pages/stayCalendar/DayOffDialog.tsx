// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { STAY_RULE_KIND, type DayOffInput, type StaffDayOff, type StayCalendar } from '@/api/stayRulesApi';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { SelectMenu } from '@/ui/SelectMenu';

import { MAXIMUM_STAY_RULE_NAME } from '../../../../api/src/shared/booking/stayRules.types';
import { WeekdayToggles } from '../catalog/packageRules/WeekdayToggles';
import { useStayRuleActions } from './useStayRuleActions';
import '@/styles/packageRules.css';

const BLOCK_OPTIONS = [
  { id: 'both', label: 'Sem entradas e sem saídas' },
  { id: 'arrival', label: 'Só sem entradas' },
  { id: 'departure', label: 'Só sem saídas' },
];

type DayOffDialogProps = { readonly dayOff: StaffDayOff | undefined; readonly onClose: () => void; readonly onSaved: (calendar: StayCalendar) => void };

// A weekly staff day off: nobody arrives (or leaves) that weekday, for every package.
export function DayOffDialog({ dayOff, onClose, onSaved }: DayOffDialogProps): ReactNode {
  const actions = useStayRuleActions();
  const [draft, setDraft] = useState<DayOffInput>(() => ({ label: dayOff?.label ?? '', weekdays: dayOff?.weekdays ?? [], blocks: dayOff?.blocks ?? 'both' }));
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSave(): Promise<void> {
    if (draft.label.trim().length < 2) return setError('Dê um nome à folga.');
    if (draft.weekdays.length === 0) return setError('Marque ao menos um dia.');
    setError(undefined);
    setIsSaving(true);
    const calendar = await actions.save({ kind: STAY_RULE_KIND.DAY_OFF, ruleId: dayOff?.id, rule: { ...draft, label: draft.label.trim() } });
    setIsSaving(false);
    if (calendar) onSaved(calendar);
  }

  return (
    <Modal title={dayOff ? `Folga: ${dayOff.label}` : 'Nova folga da equipe'} onClose={onClose}>
      <Field label="Nome" error={error}>
        {(props) => <input {...props} maxLength={MAXIMUM_STAY_RULE_NAME} value={draft.label} placeholder="Ex.: Folga da equipe" onChange={(event) => setDraft({ ...draft, label: event.target.value })} />}
      </Field>
      <div className="field">
        <span className="field-label">Dias da semana</span>
        <WeekdayToggles label="Dias da folga" values={draft.weekdays} onChange={(weekdays) => setDraft({ ...draft, weekdays })} />
      </div>
      <Field label="O que fica bloqueado">
        {(props) => <SelectMenu id={props.id} label="O que fica bloqueado" value={draft.blocks} options={BLOCK_OPTIONS} onChange={(value) => setDraft({ ...draft, blocks: value as DayOffInput['blocks'] })} />}
      </Field>
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
