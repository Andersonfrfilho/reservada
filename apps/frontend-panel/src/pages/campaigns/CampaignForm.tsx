// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveCampaign, type Campaign, type CampaignInput } from '@/api/campaignsApi';
import { errorMessage } from '@/api/http';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';
import { Field, Toggle } from '@/ui/Field';
import { Stepper } from '@/ui/Stepper';
import { useToast } from '@/ui/Toast';

type CampaignFormProps = { readonly campaign: Campaign; readonly onSaved: (campaign: Campaign) => void };

const MAXIMUM_PERCENT = 100;

function validate(draft: CampaignInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (draft.isActive && !draft.title.trim()) errors.title = 'Informe o título da campanha.';
  if (draft.validFrom && draft.validTo && draft.validTo < draft.validFrom) errors.validTo = 'O fim não pode ser antes do início.';
  if (draft.couponCode && !/^[A-Za-z0-9-]{4,24}$/.test(draft.couponCode.trim())) errors.couponCode = 'Use de 4 a 24 letras, números ou hífen.';
  if (!draft.leadTag.trim() || draft.leadTag.includes(',')) errors.leadTag = 'Informe uma etiqueta sem vírgula.';
  return errors;
}

export function CampaignForm({ campaign, onSaved }: CampaignFormProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState<CampaignInput>(campaign);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  function patch(change: Partial<CampaignInput>): void {
    setDraft({ ...draft, ...change });
  }

  async function handleSave(): Promise<void> {
    const found = validate(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error('Corrija os campos destacados.');
      return;
    }
    setIsSaving(true);
    try {
      const saved = await saveCampaign({ ...draft, title: draft.title.trim(), text: draft.text.trim(), terms: draft.terms.trim(), leadTag: draft.leadTag.trim() });
      setDraft(saved);
      onSaved(saved);
      toast.success('Campanha salva.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="campaign-title">
      <h2 id="campaign-title">Cupom de desconto</h2>
      <Toggle label="Campanha ligada (aparece no site)" isChecked={draft.isActive} onChange={(isActive) => patch({ isActive })} />
      <Toggle label="Aplicar o desconto sozinho, sem digitar o cupom" isChecked={draft.isAutomatic} onChange={(isAutomatic) => patch({ isAutomatic })} />
      <p className="hint">{draft.isAutomatic ? 'Toda reserva feita no período já sai com o desconto.' : 'O site mostra o desconto nos pacotes, mas só vale com o cupom digitado na reserva.'}</p>
      <div className="form-grid">
        <div className="is-wide"><Field label="Título do botão e da janela" error={errors.title}>{(props) => <input {...props} maxLength={120} value={draft.title} onChange={(event) => patch({ title: event.target.value })} />}</Field></div>
        <div className="is-wide"><Field label="Texto da janela" hint="Aparece acima do formulário de contato.">{(props) => <textarea {...props} maxLength={600} value={draft.text} onChange={(event) => patch({ text: event.target.value })} />}</Field></div>
        <div className="is-wide"><Stepper label="Desconto" value={draft.discountPercent} minimum={1} maximum={MAXIMUM_PERCENT} unit={() => '%'} onChange={(discountPercent) => patch({ discountPercent })} /></div>
        <Field label="Código do cupom" hint={draft.couponCode ? 'Quem reserva digita este código.' : 'Deixe vazio para o sistema criar um código.'} error={errors.couponCode}>
          {(props) => <input {...props} maxLength={24} autoCapitalize="characters" spellCheck={false} value={draft.couponCode} onChange={(event) => patch({ couponCode: event.target.value.toUpperCase() })} />}
        </Field>
        <Field label="Vale a partir de">{(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={draft.validFrom ?? ''} onChange={(validFrom) => patch({ validFrom: validFrom || null })} isPastAllowed placeholder="Sem data" />}</Field>
        <Field label="Vale até" error={errors.validTo}>{(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={draft.validTo ?? ''} onChange={(validTo) => patch({ validTo: validTo || null })} isPastAllowed placeholder="Sem data" />}</Field>
        <div className="is-wide"><Field label="Condições" hint="Aparece na janela e no e-mail do cupom.">{(props) => <textarea {...props} maxLength={1500} value={draft.terms} onChange={(event) => patch({ terms: event.target.value })} />}</Field></div>
        <Field label="Etiqueta do cliente" hint="Quem pede o cupom ganha esta etiqueta na ficha." error={errors.leadTag}>{(props) => <input {...props} maxLength={30} value={draft.leadTag} onChange={(event) => patch({ leadTag: event.target.value })} />}</Field>
      </div>
      <div className="form-actions"><button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar campanha'}</button></div>
    </section>
  );
}
