// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { STAY_RULE_KIND, type BookingSeason, type SeasonInput, type StayCalendar } from '@/api/stayRulesApi';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';

import { MAXIMUM_CAMPAIGN_LINE, MAXIMUM_STAY_NOTICE, MAXIMUM_STAY_RULE_NAME } from '../../../../api/src/shared/booking/stayRules.types';
import { PackagesField } from './PackagesField';
import { PeriodFields } from './PeriodFields';
import { StayShapeFields } from './StayShapeFields';
import { useStayRuleActions } from './useStayRuleActions';

type SeasonDialogProps = { readonly season: BookingSeason | undefined; readonly onClose: () => void; readonly onSaved: (calendar: StayCalendar) => void };

const EMPTY_SEASON: SeasonInput = {
  name: '', startsOn: '', endsOn: '', packageIds: [], startWeekdays: [], endWeekday: null, nights: null, minNights: null, pricing: null, notice: '', campaignLine: '', isActive: true,
};

// A season: dates, packages, arrival days, how the stay ends, minimum and the notice the bot and the site show.
export function SeasonDialog({ season, onClose, onSaved }: SeasonDialogProps): ReactNode {
  const actions = useStayRuleActions();
  const [draft, setDraft] = useState<SeasonInput>(() => (season ? { ...season } : EMPTY_SEASON));
  const [error, setError] = useState<{ field: 'name' | 'period'; message: string } | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSave(): Promise<void> {
    if (draft.name.trim().length < 2) return setError({ field: 'name', message: 'Dê um nome à temporada.' });
    if (draft.startsOn === '' || draft.endsOn === '') return setError({ field: 'period', message: 'Escolha o primeiro e o último dia.' });
    setError(undefined);
    setIsSaving(true);
    const { id: _id, ...rest } = draft as SeasonInput & { readonly id?: string };
    const rule = { ...rest, name: rest.name.trim(), notice: rest.notice.trim(), campaignLine: rest.campaignLine.trim() };
    const calendar = await actions.save({ kind: STAY_RULE_KIND.SEASON, ruleId: season?.id, rule });
    setIsSaving(false);
    if (calendar) onSaved(calendar);
  }

  return (
    <Modal title={season ? `Temporada: ${season.name}` : 'Nova temporada'} onClose={onClose} isWide>
      <Field label="Nome" error={error?.field === 'name' ? error.message : undefined}>
        {(props) => <input {...props} maxLength={MAXIMUM_STAY_RULE_NAME} value={draft.name} placeholder="Ex.: Temporada de verão" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />}
      </Field>
      <PeriodFields startsOn={draft.startsOn} endsOn={draft.endsOn} error={error?.field === 'period' ? error.message : undefined} onChange={(period) => setDraft({ ...draft, ...period })} />
      <PackagesField values={draft.packageIds} emptyMeaning="todos os pacotes de hospedagem" onlyLodging onChange={(packageIds) => setDraft({ ...draft, packageIds })} />
      <StayShapeFields shape={draft} onChange={(shape) => setDraft({ ...draft, ...shape })} />
      <Field label="Aviso ao hóspede" hint="O robô manda ao confirmar a data, e o site mostra no calendário.">
        {(props) => <textarea {...props} rows={3} maxLength={MAXIMUM_STAY_NOTICE} value={draft.notice} placeholder="Ex.: De dezembro a fevereiro você pode chegar na quarta, quinta ou sexta e ficar até domingo."
          onChange={(event) => setDraft({ ...draft, notice: event.target.value })} />}
      </Field>
      <Field label="Linha de campanha (opcional)" hint="Aparece junto do destaque da temporada no site, a partir de 60 dias antes e até o fim dela.">
        {(props) => <input {...props} maxLength={MAXIMUM_CAMPAIGN_LINE} value={draft.campaignLine} placeholder="Ex.: Aproveite: válido até o Carnaval"
          onChange={(event) => setDraft({ ...draft, campaignLine: event.target.value })} />}
      </Field>
      {draft.pricing ? <p className="hint">Esta temporada tem preços próprios, vindos do pacote da empresa; eles continuam valendo.</p> : null}
      <Toggle label="Temporada ativa" isChecked={draft.isActive} onChange={(isActive) => setDraft({ ...draft, isActive })} />
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
