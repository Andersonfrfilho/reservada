// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { deletePackage, listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import type { PackageCategory, ServicePackage } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatCents } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/catalog.css';

import { PackageForm } from './packages/PackageForm';

const GROUPS: { category: PackageCategory; title: string }[] = [
  { category: 'lodging', title: 'Hospedagem' },
  { category: 'event', title: 'Eventos' },
];

export function PackagesPage(): ReactNode {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = can('catalog:manage');
  const list = useResource(listPackages, []);
  const [editing, setEditing] = useState<{ item?: ServicePackage; category: PackageCategory } | undefined>(undefined);

  async function handleDelete(item: ServicePackage): Promise<void> {
    const isConfirmed = await confirm({ title: `Excluir “${item.name}”?`, message: 'Para só esconder do robô por um tempo, use “Pausado” na edição. Excluir não pode ser desfeito.', confirmLabel: 'Excluir' });
    if (!isConfirmed) return;
    try {
      await deletePackage(item.id);
      toast.success('Pacote excluído.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  return (
    <>
      <PageHeader title="Pacotes" subtitle={canManage ? 'Valores e o que cada pacote inclui, como o robô informa.' : 'Somente leitura para o seu perfil.'}
        actions={canManage ? <button type="button" className="btn btn-primary" onClick={() => setEditing({ category: 'lodging' })}>Novo pacote</button> : undefined} />
      {list.isLoading && !list.data ? <LoadingState label="Carregando pacotes…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data ? GROUPS.map((group) => {
        const items = list.data?.filter((item) => item.category === group.category) ?? [];
        return (
          <section key={group.category} className="pkg-group" aria-label={group.title}>
            <h2>{group.title}</h2>
            {items.length === 0 ? <EmptyState title={`Nenhum pacote de ${group.title.toLowerCase()}`} action={canManage ? <button type="button" className="btn btn-secondary" onClick={() => setEditing({ category: group.category })}>Criar pacote</button> : undefined} /> : null}
            <div className="pkg-grid">
              {items.map((item) => (
                <article key={item.id} className="card pkg-card">
                  <div className="row"><h3>{item.name}</h3>{item.isPaused ? <Chip tone="gray">Pausado</Chip> : null}</div>
                  <p className="pkg-price">{item.priceCents === null ? 'Sob consulta' : formatCents(item.priceCents)}{item.priceNote ? <small className="muted"> · {item.priceNote}</small> : null}</p>
                  {item.includes ? <p className="pkg-includes">{item.includes}</p> : null}
                  {item.capacity ? <p className="muted">Capacidade: {item.capacity}</p> : null}
                  {item.notes ? <p className="muted">{item.notes}</p> : null}
                  {canManage ? (
                    <div className="action-row">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing({ item, category: item.category })}>Editar</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleDelete(item)}>Excluir</button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        );
      }) : null}
      {editing ? <PackageForm {...(editing.item ? { item: editing.item } : {})} defaultCategory={editing.category} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); list.reload(); }} /> : null}
    </>
  );
}
