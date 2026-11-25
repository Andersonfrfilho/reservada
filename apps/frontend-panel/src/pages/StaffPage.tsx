// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listStaff, updateStaff } from '@/api/botApi';
import { ApiError, errorMessage } from '@/api/http';
import type { StaffUser } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/bot.css';

import { StaffDialog, type StaffDialogMode } from './staff/StaffDialog';

export function StaffPage(): ReactNode {
  const { staff } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useResource(listStaff, []);
  const [dialog, setDialog] = useState<StaffDialogMode | undefined>(undefined);

  async function handleStatus(user: StaffUser): Promise<void> {
    const isDeactivating = user.status === 'active';
    if (isDeactivating) {
      const isConfirmed = await confirm({ title: `Desativar ${user.name}?`, message: 'Ele perde o acesso ao painel na hora. O histórico dele continua guardado e você pode reativar depois.', confirmLabel: 'Desativar' });
      if (!isConfirmed) return;
    }
    try {
      await updateStaff(user.id, { status: isDeactivating ? 'inactive' : 'active' });
      toast.success(isDeactivating ? 'Usuário desativado.' : 'Usuário reativado.');
      list.reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError && caught.code === 'LAST_OWNER' ? 'O sítio precisa ter ao menos um dono ativo.' : errorMessage(caught));
    }
  }

  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem pode entrar no painel e o que cada perfil enxerga." actions={<button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'create' })}>Novo usuário</button>} />
      {list.isLoading && !list.data ? <LoadingState /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data?.length === 0 ? <EmptyState title="Nenhum usuário" /> : null}
      <div className="list-rows">
        {list.data?.map((user) => (
          <div key={user.id} className={user.status === 'active' ? 'list-row' : 'list-row is-paused'}>
            <span aria-hidden="true" />
            <div className="list-row-main">
              <strong>{user.name}{user.id === staff?.id ? ' (você)' : ''}</strong>
              <small>{user.email}</small>
              <small>Último acesso: {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'nunca'}</small>
              <span className="row"><Chip tone="teal">{ROLE_LABEL[user.role]}</Chip><Chip tone={user.status === 'active' ? 'green' : 'gray'}>{user.status === 'active' ? 'Ativo' : 'Desativado'}</Chip></span>
            </div>
            <div className="list-row-actions">
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setDialog({ kind: 'edit', user })}>Editar perfil</button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setDialog({ kind: 'password', user })}>Redefinir senha</button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleStatus(user)}>{user.status === 'active' ? 'Desativar' : 'Reativar'}</button>
            </div>
          </div>
        ))}
      </div>
      {dialog ? <StaffDialog mode={dialog} onClose={() => setDialog(undefined)} onSaved={() => { setDialog(undefined); list.reload(); }} /> : null}
    </>
  );
}
