// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { deleteMenuItem, listMenuItems, updateMenuItem } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import type { MenuItem } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatCents } from '@/lib/format';
import { WEEKDAY_SHORT } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Toggle } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/catalog.css';

import { MenuItemForm } from './menu/MenuItemForm';

function describeWeekdays(weekdays: number[]): string {
  if (weekdays.length === 7) return 'Todos os dias';
  return weekdays.map((day) => WEEKDAY_SHORT[day]).join(', ') || 'Nenhum dia';
}

function groupByCategory(items: MenuItem[]): [string, MenuItem[]][] {
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  return [...groups.entries()];
}

export function MenuPage(): ReactNode {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = can('catalog:manage');
  const list = useResource(listMenuItems, []);
  const [editing, setEditing] = useState<MenuItem | 'new' | undefined>(undefined);

  async function handleDelete(item: MenuItem): Promise<void> {
    const isConfirmed = await confirm({ title: `Excluir “${item.name}”?`, message: 'O prato some do cardápio do robô. Isso não pode ser desfeito.', confirmLabel: 'Excluir' });
    if (!isConfirmed) return;
    try {
      await deleteMenuItem(item.id);
      toast.success('Prato excluído.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  async function handleAvailability(item: MenuItem, isAvailable: boolean): Promise<void> {
    try {
      const { id, photoUrl, ...input } = item;
      void id; void photoUrl;
      await updateMenuItem(item.id, { ...input, isAvailable });
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  const groups = groupByCategory(list.data ?? []);

  return (
    <>
      <PageHeader title="Cardápio" subtitle={canManage ? 'Pratos que o robô mostra e aceita em pedidos antecipados.' : 'Somente leitura para o seu perfil.'}
        actions={canManage ? <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Novo prato</button> : undefined} />
      {list.isLoading && !list.data ? <LoadingState label="Carregando cardápio…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data?.length === 0 ? <EmptyState title="Cardápio vazio" hint={canManage ? 'Cadastre o primeiro prato para o robô poder oferecer.' : 'Peça ao gerente para cadastrar os pratos.'} /> : null}
      {groups.map(([category, items]) => (
        <section key={category} className="menu-group" aria-label={category}>
          <h2>{category}</h2>
          <div className="menu-grid">
            {items.map((item) => (
              <article key={item.id} className={item.isAvailable ? 'menu-item' : 'menu-item is-off'}>
                {item.photoUrl ? <img className="menu-photo" src={item.photoUrl} alt={item.name} loading="lazy" /> : <span className="menu-photo" aria-hidden="true">🍽️</span>}
                <div>
                  <h3>{item.name}</h3>
                  <strong>{formatCents(item.priceCents)}</strong>
                  {item.description ? <p>{item.description}</p> : null}
                  <p>{describeWeekdays(item.weekdays)}{item.serveFrom && item.serveUntil ? ` · ${item.serveFrom} às ${item.serveUntil}` : ''}</p>
                </div>
                <div className="menu-item-actions">
                  {canManage ? (
                    <>
                      <Toggle label={item.isAvailable ? 'Disponível' : 'Indisponível'} isChecked={item.isAvailable} onChange={(value) => void handleAvailability(item, value)} />
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(item)}>Editar</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleDelete(item)}>Excluir</button>
                    </>
                  ) : <Chip tone={item.isAvailable ? 'green' : 'gray'}>{item.isAvailable ? 'Disponível' : 'Indisponível'}</Chip>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      {editing ? <MenuItemForm {...(editing === 'new' ? {} : { item: editing })} categories={groups.map(([name]) => name)} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); list.reload(); }} /> : null}
    </>
  );
}
