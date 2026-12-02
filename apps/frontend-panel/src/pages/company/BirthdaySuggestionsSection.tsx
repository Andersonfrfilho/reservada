// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { fetchBirthdaySuggestions, saveBirthdaySuggestions } from '@/api/reservationsApi';
import { useResource } from '@/hooks/useResource';
import { MAXIMUM_SUGGESTION_LENGTH, ZODIAC_LABEL, ZODIAC_SIGNS } from '@/lib/birthday';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

// The staff-only suggestion shown in the reservation detail for each sign (the guest never sees it); empty = the default text.
export function BirthdaySuggestionsSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(fetchBirthdaySuggestions, []);
  const [draft, setDraft] = useState<Record<string, string> | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!resource.data) return <LoadingState label="Carregando…" />;
  const { suggestions, defaults } = resource.data;
  const current = draft ?? suggestions;

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    setError(undefined);
    try {
      resource.setData(await saveBirthdaySuggestions(current));
      setDraft(undefined);
      toast.success('Sugestões salvas.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-birthday-suggestions">
      <h2 id="company-birthday-suggestions">Sugestões de mimo por signo</h2>
      <p className="hint">Só a equipe vê, no detalhe da reserva, quando o hóspede informa a data de nascimento. Apague o texto para voltar ao padrão.</p>
      <div className="form-grid">
        {ZODIAC_SIGNS.map((sign) => (
          <Field key={sign} label={ZODIAC_LABEL[sign]}>
            {(props) => <input {...props} value={current[sign] ?? ''} maxLength={MAXIMUM_SUGGESTION_LENGTH} placeholder={defaults[sign]} onChange={(event) => setDraft({ ...current, [sign]: event.target.value })} />}
          </Field>
        ))}
      </div>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || draft === undefined} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar sugestões'}</button>
      </div>
    </section>
  );
}
