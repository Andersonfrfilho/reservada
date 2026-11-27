// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveReservationRules, type ReservationRules } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { Icon } from '@/ui/Icon';
import { Stepper } from '@/ui/Stepper';
import { useToast } from '@/ui/Toast';

const MAXIMUM_MIN_DAYS = 60;
const MAXIMUM_CHANGES = 10;

type ReservationRulesSectionProps = { readonly rules: ReservationRules; readonly onSaved: (rules: ReservationRules) => void };

function pluralize(value: number, singular: string, plural: string): string {
  return value === 1 ? singular : plural;
}

function summarize(rules: ReservationRules): string {
  if (rules.guestRescheduleMaxChanges === 0) return 'O hóspede não troca a data sozinho: pede à equipe.';
  const deadline = rules.guestRescheduleMinDays === 0 ? 'até o dia da entrada' : `até ${rules.guestRescheduleMinDays} ${pluralize(rules.guestRescheduleMinDays, 'dia', 'dias')} antes da entrada`;
  return `O hóspede troca a data sozinho ${deadline}, no máximo ${rules.guestRescheduleMaxChanges} ${pluralize(rules.guestRescheduleMaxChanges, 'vez', 'vezes')} por reserva, se as novas datas estiverem livres.`;
}

export function ReservationRulesSection({ rules, onSaved }: ReservationRulesSectionProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState(rules);
  const [isSaving, setIsSaving] = useState(false);
  const isDirty = draft.guestRescheduleMinDays !== rules.guestRescheduleMinDays || draft.guestRescheduleMaxChanges !== rules.guestRescheduleMaxChanges;

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      const saved = await saveReservationRules(draft);
      setDraft(saved);
      onSaved(saved);
      toast.success('Regras de reserva salvas.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section id="reservas" className="card company-card" aria-label="Regras de reserva">
      <h2>Troca de data pelo hóspede</h2>
      <p className="hint">Vale para hospedagem e mesa, na mesma unidade e com o mesmo número de pessoas. A reserva mantém o status.</p>
      <div className="form-grid">
        <Stepper label="Prazo" hint="Até quantos dias antes da entrada o hóspede ainda pode trocar." value={draft.guestRescheduleMinDays} minimum={0} maximum={MAXIMUM_MIN_DAYS}
          unit={(value) => pluralize(value, 'dia antes', 'dias antes')} onChange={(guestRescheduleMinDays) => setDraft({ ...draft, guestRescheduleMinDays })} />
        <Stepper label="Trocas por reserva" hint="Zero desliga a troca: o hóspede fala com a equipe." value={draft.guestRescheduleMaxChanges} minimum={0} maximum={MAXIMUM_CHANGES}
          unit={(value) => pluralize(value, 'troca', 'trocas')} onChange={(guestRescheduleMaxChanges) => setDraft({ ...draft, guestRescheduleMaxChanges })} />
      </div>
      <p className="rules-summary" role="status"><Icon name="calendar" />{summarize(draft)}</p>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !isDirty} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar regras'}</button>
      </div>
    </section>
  );
}
