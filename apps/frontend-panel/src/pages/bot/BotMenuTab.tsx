// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { deleteMenuOption, listMenuOptions, updateMenuOption } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { MenuOption } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { MENU_ACTION_LABEL } from '@/lib/labels';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { MenuOptionForm } from './MenuOptionForm';

function toInput(option: MenuOption, changes: Partial<MenuOption>): Omit<MenuOption, 'id'> {
  const { id, ...rest } = option;
  void id;
  return { ...rest, ...changes };
}

export function BotMenuTab(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const list = useResource(listMenuOptions, []);
  const [editing, setEditing] = useState<MenuOption | 'new' | undefined>(undefined);
  const options = [...(list.data ?? [])].sort((first, second) => first.position - second.position);

  async function guard(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  function handleMove(index: number, direction: -1 | 1): Promise<void> {
    const reordered = [...options];
    const target = index + direction;
    const [moved] = reordered.splice(index, 1);
    if (!moved) return Promise.resolve();
    reordered.splice(target, 0, moved);
    return guard(() => Promise.all(reordered.map((option, position) => (option.position === position ? undefined : updateMenuOption(option.id, toInput(option, { position }))))));
  }

  async function handleDelete(option: MenuOption): Promise<void> {
    const isConfirmed = await confirm({ title: `Excluir “${option.title}”?`, message: 'A opção some do menu do robô. Para esconder por um tempo, use “Pausada”.', confirmLabel: 'Excluir' });
    if (isConfirmed) await guard(() => deleteMenuOption(option.id));
  }

  if (list.isLoading && !list.data) return <LoadingState />;
  if (list.error && !list.data) return <ErrorState message={list.error} onRetry={list.reload} />;

  return (
    <>
      <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Nova opção</button></div>
      <p className="muted">O WhatsApp aceita até 10 opções em uma lista. A ordem abaixo é a ordem do menu.</p>
      {options.length === 0 ? <EmptyState title="Menu sem opções" hint="Crie a primeira opção para o robô ter o que mostrar." /> : null}
      <div className="list-rows">
        {options.map((option, index) => (
          <div key={option.id} className={option.isPaused ? 'list-row is-paused' : 'list-row'}>
            <div className="reorder">
              <button type="button" className="icon-btn" aria-label={`Subir ${option.title}`} disabled={index === 0} onClick={() => void handleMove(index, -1)}><Icon name="up" /></button>
              <button type="button" className="icon-btn" aria-label={`Descer ${option.title}`} disabled={index === options.length - 1} onClick={() => void handleMove(index, 1)}><Icon name="down" /></button>
            </div>
            <div className="list-row-main"><strong>{option.title}</strong><small>{option.description || 'Sem descrição'}</small><small>→ {MENU_ACTION_LABEL[option.action]}</small></div>
            <div className="list-row-actions">
              <Toggle label="Pausada" isChecked={option.isPaused} onChange={(value) => void guard(() => updateMenuOption(option.id, toInput(option, { isPaused: value })))} />
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(option)}>Editar</button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleDelete(option)}>Excluir</button>
            </div>
          </div>
        ))}
      </div>
      {editing ? <MenuOptionForm {...(editing === 'new' ? {} : { option: editing })} nextPosition={options.length} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); list.reload(); }} /> : null}
    </>
  );
}
