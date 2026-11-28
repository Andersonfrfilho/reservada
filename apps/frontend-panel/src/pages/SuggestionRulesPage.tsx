// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { deleteSuggestionRule, listSuggestionRules, reorderSuggestionRules, type SuggestionRule } from '@/api/suggestionsApi';
import { useResource } from '@/hooks/useResource';
import { describeConditions, SUGGESTION_ACTION } from '@/lib/suggestions';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { SuggestionRuleDialog } from './suggestions/SuggestionRuleDialog';
import '@/styles/suggestions.css';

function describeAction(rule: SuggestionRule): string {
  if (rule.actionKind === SUGGESTION_ACTION.NOTE) return `Anotação: ${rule.note}`;
  const target = rule.actionLabel ?? 'item removido';
  return rule.actionKind === SUGGESTION_ACTION.ADDON ? `Opcional: ${target}` : `Campanha: ${target}`;
}

// Panel > Sugestões por perfil: "se o perfil for X → sugerir Y", in priority order (the first rule is the most important).
export function SuggestionRulesPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(listSuggestionRules, []);
  const [editing, setEditing] = useState<SuggestionRule | undefined>(undefined);
  const [isCreating, setIsCreating] = useState(false);
  const rules = resource.data ?? [];

  async function handleMove(index: number, step: -1 | 1): Promise<void> {
    const ids = rules.map((rule) => rule.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target] ?? '', ids[index] ?? ''];
    try {
      resource.setData(await reorderSuggestionRules(ids));
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  async function handleDelete(rule: SuggestionRule): Promise<void> {
    if (!(await confirm({ title: 'Apagar a regra?', message: `A regra "${rule.name}" deixa de gerar sugestões. As reservas não mudam.`, confirmLabel: 'Apagar', isDestructive: true }))) return;
    try {
      resource.setData(await deleteSuggestionRule(rule.id));
      toast.success('Regra apagada.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  return (
    <>
      <PageHeader title="Sugestões por perfil" subtitle="Se o perfil do hóspede combinar, a equipe vê uma sugestão (opcional, cupom ou anotação) no detalhe da reserva." />
      <p className="hint">O hóspede só vê a regra marcada com "mostrar ao hóspede" e só se aceitou receber ofertas personalizadas. Idade, signo e motivo nunca aparecem para ele.</p>
      <div className="action-row"><button type="button" className="btn btn-primary" onClick={() => setIsCreating(true)}><Icon name="plus" />Nova regra</button></div>
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data && rules.length === 0 ? <EmptyState title="Nenhuma regra ainda" hint="Crie a primeira, por exemplo: aniversário durante a estadia → sugerir o pacote de comemoração." /> : null}
      {rules.length > 0 ? (
        <section className="card">
          <ul className="rule-list">
            {rules.map((rule, index) => (
              <li key={rule.id}>
                <div className="rule-main">
                  <strong>{index + 1}. {rule.name}</strong>
                  <span>{describeConditions(rule.conditions)}</span>
                  <small className="muted">{describeAction(rule)}</small>
                  <div className="rule-chips">
                    {rule.isActive ? <Chip tone="green">Ativa</Chip> : <Chip tone="gray">Desligada</Chip>}
                    {rule.showToGuest ? <Chip tone="teal">Também ao hóspede</Chip> : <Chip tone="outline">Só equipe</Chip>}
                    {rule.actionKind !== SUGGESTION_ACTION.NOTE && !rule.isActionAvailable ? <Chip tone="amber">Item pausado ou removido</Chip> : null}
                  </div>
                </div>
                <div className="rule-actions">
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Subir ${rule.name}`} disabled={index === 0} onClick={() => void handleMove(index, -1)}><Icon name="up" /></button>
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Descer ${rule.name}`} disabled={index === rules.length - 1} onClick={() => void handleMove(index, 1)}><Icon name="down" /></button>
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(rule)}>Editar</button>
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Apagar ${rule.name}`} onClick={() => void handleDelete(rule)}><Icon name="trash" /></button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {editing || isCreating ? (
        <SuggestionRuleDialog key={editing?.id ?? 'new'} rule={editing} onClose={() => { setEditing(undefined); setIsCreating(false); }}
          onSaved={(saved) => { resource.setData(saved); setEditing(undefined); setIsCreating(false); }} />
      ) : null}
    </>
  );
}
