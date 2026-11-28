// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listAddons } from '@/api/addonsApi';
import { listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import { createSuggestionRule, updateSuggestionRule, type SuggestionRule, type SuggestionRuleInput } from '@/api/suggestionsApi';
import { couponsAdminApi } from '@/coupons/couponsAdminApi';
import { useResource } from '@/hooks/useResource';
import { MAXIMUM_SUGGESTION_NAME, MAXIMUM_SUGGESTION_NOTE, SUGGESTION_ACTION, type SuggestionAction } from '@/lib/suggestions';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { RuleConditionsFields } from './RuleConditionsFields';

const ACTION_OPTIONS = [
  { id: SUGGESTION_ACTION.ADDON, label: 'Sugerir um opcional' },
  { id: SUGGESTION_ACTION.COUPON, label: 'Sugerir uma campanha (cupom)' },
  { id: SUGGESTION_ACTION.NOTE, label: 'Anotação para a equipe' },
];

type SuggestionRuleDialogProps = { rule: SuggestionRule | undefined; onClose: () => void; onSaved: (rules: SuggestionRule[]) => void };

async function listCampaignOptions(): Promise<{ id: string; label: string }[]> {
  const page = await couponsAdminApi.listCampaigns({ page: 1, pageSize: 100, sort: 'createdAt', order: 'asc' } as Parameters<typeof couponsAdminApi.listCampaigns>[0]);
  return page.data.map((campaign) => ({ id: campaign.id, label: campaign.title || campaign.name }));
}

// "Se o perfil for X, sugerir Y": all conditions optional (all must hold), one action, a flag to show it to the guest too.
export function SuggestionRuleDialog({ rule, onClose, onSaved }: SuggestionRuleDialogProps): ReactNode {
  const toast = useToast();
  const addons = useResource(listAddons, []);
  const campaigns = useResource(listCampaignOptions, []);
  const packages = useResource(listPackages, []);
  const [draft, setDraft] = useState<SuggestionRuleInput>({
    name: rule?.name ?? '', conditions: rule?.conditions ?? {}, actionKind: rule?.actionKind ?? SUGGESTION_ACTION.ADDON, actionRef: rule?.actionRef ?? null,
    note: rule?.note ?? '', showToGuest: rule?.showToGuest ?? false, isActive: rule?.isActive ?? true,
  });
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isNote = draft.actionKind === SUGGESTION_ACTION.NOTE;
  const targetOptions = draft.actionKind === SUGGESTION_ACTION.ADDON ? (addons.data ?? []).map((addon) => ({ id: addon.id, label: addon.name })) : (campaigns.data ?? []);
  const packageOptions = (packages.data ?? []).map((item) => ({ id: item.id, label: item.name }));

  function handleActionChange(value: string): void {
    setDraft({ ...draft, actionKind: value as SuggestionAction, actionRef: null, showToGuest: value === SUGGESTION_ACTION.NOTE ? false : draft.showToGuest });
  }

  async function handleSave(): Promise<void> {
    if (draft.name.trim().length < 2) return setError('Dê um nome à regra.');
    if (isNote && draft.note.trim() === '') return setError('Escreva o texto da anotação.');
    if (!isNote && draft.actionRef === null) return setError(draft.actionKind === SUGGESTION_ACTION.ADDON ? 'Escolha o opcional.' : 'Escolha a campanha.');
    setError(undefined);
    setIsSaving(true);
    try {
      const input = { ...draft, name: draft.name.trim(), note: isNote ? draft.note.trim() : '', actionRef: isNote ? null : draft.actionRef };
      const rules = rule ? await updateSuggestionRule(rule.id, input) : await createSuggestionRule(input);
      toast.success(rule ? 'Regra salva.' : 'Regra criada.');
      onSaved(rules);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={rule ? `Regra: ${rule.name}` : 'Nova regra de sugestão'} onClose={onClose} isWide>
      <Field label="Nome da regra" error={error !== undefined && draft.name.trim().length < 2 ? error : undefined}>
        {(props) => <input {...props} maxLength={MAXIMUM_SUGGESTION_NAME} value={draft.name} placeholder="Ex.: Aniversário na estadia" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />}
      </Field>
      <h3 className="rule-section">Se o perfil for…</h3>
      <p className="hint">Todas as condições preenchidas precisam valer juntas. Sem nenhuma, a regra vale para toda reserva.</p>
      <RuleConditionsFields conditions={draft.conditions} packageOptions={packageOptions} onChange={(conditions) => setDraft({ ...draft, conditions })} />
      <h3 className="rule-section">…sugerir</h3>
      <div className="form-grid">
        <Field label="O que fazer">{(props) => <SelectMenu id={props.id} label="O que fazer" value={draft.actionKind} options={ACTION_OPTIONS} onChange={handleActionChange} />}</Field>
        {isNote ? (
          <div className="is-wide"><Field label="Texto para a equipe" error={error !== undefined && draft.note.trim() === '' ? error : undefined}>
            {(props) => <textarea {...props} rows={3} maxLength={MAXIMUM_SUGGESTION_NOTE} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />}
          </Field></div>
        ) : (
          <Field label={draft.actionKind === SUGGESTION_ACTION.ADDON ? 'Opcional' : 'Campanha'} error={error !== undefined && draft.actionRef === null ? error : undefined}>
            {(props) => <SelectMenu id={props.id} label="Escolher" value={draft.actionRef ?? ''} options={[{ id: '', label: 'Escolher…' }, ...targetOptions]} onChange={(value) => setDraft({ ...draft, actionRef: value === '' ? null : value })} />}
          </Field>
        )}
        {isNote ? null : <div className="is-wide"><Toggle label="Mostrar também ao hóspede (só se ele aceitou receber ofertas)" isChecked={draft.showToGuest} onChange={(showToGuest) => setDraft({ ...draft, showToGuest })} /></div>}
        <div className="is-wide"><Toggle label="Regra ativa" isChecked={draft.isActive} onChange={(isActive) => setDraft({ ...draft, isActive })} /></div>
      </div>
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
