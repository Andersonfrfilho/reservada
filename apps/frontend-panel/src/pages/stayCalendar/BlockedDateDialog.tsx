// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { STAY_RULE_KIND, type BlockedDate, type BlockedDateInput, type StayCalendar, type StayRuleShape } from '@/api/stayRulesApi';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { SelectMenu } from '@/ui/SelectMenu';

import { MAXIMUM_STAY_RULE_NAME } from '../../../../api/src/shared/booking/stayRules.types';
import { PackagesField } from './PackagesField';
import { PeriodFields } from './PeriodFields';
import { StayShapeFields } from './StayShapeFields';
import { useStayRuleActions } from './useStayRuleActions';

const MODE_OPTIONS = [
  { id: 'closed', label: 'Fechado (ninguém chega, fica ou sai)' },
  { id: 'special', label: 'Regra especial de entrada e duração' },
];
const EMPTY_SHAPE: StayRuleShape = { startWeekdays: [], endWeekday: null, nights: null, minNights: null };

type BlockedDateDialogProps = { readonly blocked: BlockedDate | undefined; readonly onClose: () => void; readonly onSaved: (calendar: StayCalendar) => void };

// One day or a range: closed (maintenance, private event) or with its own rule (New Year's Eve: 4 nights fixed). Wins over the season.
export function BlockedDateDialog({ blocked, onClose, onSaved }: BlockedDateDialogProps): ReactNode {
  const actions = useStayRuleActions();
  const [draft, setDraft] = useState<BlockedDateInput>(() => ({
    label: blocked?.label ?? '', startsOn: blocked?.startsOn ?? '', endsOn: blocked?.endsOn ?? '', mode: blocked?.mode ?? 'closed', packageIds: blocked?.packageIds ?? [], rule: blocked?.rule ?? null,
  }));
  const [error, setError] = useState<{ field: 'label' | 'period'; message: string } | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isSpecial = draft.mode === 'special';

  async function handleSave(): Promise<void> {
    if (draft.label.trim().length < 2) return setError({ field: 'label', message: 'Diga o motivo (aparece para o hóspede).' });
    if (draft.startsOn === '' || draft.endsOn === '') return setError({ field: 'period', message: 'Escolha o primeiro e o último dia.' });
    setError(undefined);
    setIsSaving(true);
    const rule = { ...draft, label: draft.label.trim(), rule: isSpecial ? draft.rule ?? EMPTY_SHAPE : null };
    const calendar = await actions.save({ kind: STAY_RULE_KIND.BLOCKED_DATE, ruleId: blocked?.id, rule });
    setIsSaving(false);
    if (calendar) onSaved(calendar);
  }

  return (
    <Modal title={blocked ? `Data: ${blocked.label}` : 'Nova data bloqueada'} onClose={onClose} isWide>
      <Field label="Motivo" hint="O site mostra no calendário e o robô explica com ele." error={error?.field === 'label' ? error.message : undefined}>
        {(props) => <input {...props} maxLength={MAXIMUM_STAY_RULE_NAME} value={draft.label} placeholder="Ex.: Manutenção da piscina" onChange={(event) => setDraft({ ...draft, label: event.target.value })} />}
      </Field>
      <PeriodFields startsOn={draft.startsOn} endsOn={draft.endsOn} error={error?.field === 'period' ? error.message : undefined} onChange={(period) => setDraft({ ...draft, ...period })} />
      <Field label="Tipo">
        {(props) => <SelectMenu id={props.id} label="Tipo" value={draft.mode} options={MODE_OPTIONS} onChange={(value) => setDraft({ ...draft, mode: value as BlockedDateInput['mode'], rule: value === 'special' ? draft.rule ?? EMPTY_SHAPE : draft.rule })} />}
      </Field>
      <PackagesField values={draft.packageIds} emptyMeaning="todos os pacotes" onlyLodging={false} onChange={(packageIds) => setDraft({ ...draft, packageIds })} />
      {isSpecial ? <StayShapeFields shape={draft.rule ?? EMPTY_SHAPE} onChange={(shape) => setDraft({ ...draft, rule: shape })} /> : null}
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
