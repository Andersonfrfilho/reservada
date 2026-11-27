// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveReviewLink } from '@/api/companyApi';
import { errorMessage } from '@/api/http';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

type ReviewLinkSectionProps = { readonly reviewUrl: string; readonly onSaved: (reviewUrl: string) => void };

function describeProblem(value: string): string | undefined {
  if (value.trim() === '') return undefined;
  try {
    return new URL(value.trim()).protocol === 'https:' ? undefined : 'Use um endereço que comece com https://';
  } catch {
    return 'Use um endereço completo, como https://…';
  }
}

export function ReviewLinkSection({ reviewUrl, onSaved }: ReviewLinkSectionProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState(reviewUrl);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isDirty = draft.trim() !== reviewUrl;

  async function handleSave(): Promise<void> {
    const problem = describeProblem(draft);
    setError(problem);
    if (problem) return;
    setIsSaving(true);
    try {
      const saved = await saveReviewLink(draft.trim());
      setDraft(saved.reviewUrl);
      onSaved(saved.reviewUrl);
      toast.success(saved.reviewUrl ? 'Link de avaliação salvo.' : 'Link de avaliação removido.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card company-card" aria-labelledby="company-review-link">
      <h2 id="company-review-link">Link de avaliação</h2>
      <p className="hint">Para onde vai o hóspede avaliar a estadia (Google, Booking…). Com o link preenchido, o e-mail de avaliação depois da saída leva o botão “Avaliar a estadia”. Vazio: esse e-mail não é enviado.</p>
      <div className="form-grid">
        <div className="is-wide">
          <Field label="Endereço da avaliação" error={error}>
            {(props) => <input {...props} type="url" inputMode="url" maxLength={500} placeholder="https://" autoComplete="off" spellCheck={false} value={draft}
              onBlur={() => setError(describeProblem(draft))} onChange={(event) => { setDraft(event.target.value); setError(undefined); }} />}
          </Field>
        </div>
      </div>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !isDirty} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar link'}</button>
      </div>
    </section>
  );
}
