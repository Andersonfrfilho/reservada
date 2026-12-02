// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import type { ImageEditResult } from '@adatechnology/image-editor-ui';
import type { RecoverAccountParams } from '@adatechnology/user-ui';

import { errorMessage } from '@/api/http';
import { listStaff, resetStaffPassword, updateStaff, createStaff, type UpdateStaffInput } from '@/api/botApi';
import { recoverStaffAccess } from '@/api/staffAccountApi';
import { removeStaffAvatar, uploadStaffAvatar } from '@/api/staffAvatarApi';
import type { Role, StaffUser } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useListQuery } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { ROLE_LABEL } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { CreateMemberDialog, type CreateMemberSubmit, EditMemberDialog, PasswordMemberDialog } from '@/staff/StaffMemberDialogs';
import { StaffMemberActions } from '@/staff/StaffMemberActions';
import { STAFF_ROLE_OPTIONS, STAFF_SORTABLE_COLUMNS, STAFF_STATUS_OPTIONS, queryStaff, statusOf } from '@/staff/staffListModel';
import { toProfile } from '@/staff/teamApi';
import { BatchActionBar } from '@/ui/BatchActionBar';
import { Chip } from '@/ui/Chip';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { Icon } from '@/ui/Icon';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';
import { UserPhoto } from '@/ui/UserPhoto';

const AVATAR_SIDE_PIXELS = 512;
const STATUS_VIEW = {
  active: { tone: 'green', label: 'Ativo', icon: 'check' },
  inactive: { tone: 'gray', label: 'Inativo', icon: 'close' },
  locked: { tone: 'amber', label: 'Bloqueado', icon: 'clock' },
} as const;

type Dialog = { readonly kind: 'create' } | { readonly kind: 'edit' | 'password' | 'photo'; readonly member: StaffUser };

function StatusChip({ member }: { readonly member: StaffUser }): ReactNode {
  const view = STATUS_VIEW[statusOf(member)];
  return <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>;
}

const COLUMNS: readonly DataTableColumn<StaffUser>[] = [
  { id: 'name', header: 'Nome', isSortable: true, render: (member) => <span className="staff-name"><UserPhoto name={member.name} url={member.avatarUrl} /><strong>{member.name}</strong></span> },
  { id: 'email', header: 'E-mail', isSortable: true, render: (member) => member.email },
  { id: 'role', header: 'Papel', isSortable: true, render: (member) => ROLE_LABEL[member.role] },
  { id: 'status', header: 'Situação', isSortable: true, render: (member) => <StatusChip member={member} /> },
  { id: 'lastLoginAt', header: 'Último acesso', isSortable: true, render: (member) => formatDateTime(member.lastLoginAt) },
];

export function StaffPage(): ReactNode {
  const toast = useToast();
  const { staff: self } = useAuth();
  const listQuery = useListQuery({ multiKeys: ['role', 'status'], sortableColumns: STAFF_SORTABLE_COLUMNS });
  const team = useResource(listStaff, []);
  const [dialog, setDialog] = useState<Dialog>();
  const [isSaving, setIsSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const { rows, total } = queryStaff(team.data ?? [], {
    search: listQuery.search, roles: listQuery.multi.role, statuses: listQuery.multi.status,
    sortBy: listQuery.sortBy, sortDirection: listQuery.sortDirection, page: listQuery.page, perPage: listQuery.perPage,
  });

  async function runSave(action: () => Promise<unknown>, success: string, closes = true): Promise<void> {
    setIsSaving(true);
    try {
      await action();
      toast.success(success);
      if (closes) setDialog(undefined);
      team.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  const update = (member: StaffUser, input: UpdateStaffInput, success: string, closes = false): Promise<void> => runSave(() => updateStaff(member.id, input), success, closes);

  // Errors reach the SDK panel, which prints the server's text under the field.
  async function recover(member: StaffUser, params: RecoverAccountParams): Promise<void> {
    await recoverStaffAccess({ staffId: member.id, ...params });
    team.reload();
  }

  async function handleBatchStatus(status: 'active' | 'inactive'): Promise<void> {
    const targets = (team.data ?? []).filter((member) => selectedIds.has(member.id) && member.id !== self?.id && member.status !== status);
    const results = await Promise.allSettled(targets.map((member) => updateStaff(member.id, { status })));
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) toast.error(`${failed.length} de ${targets.length} não puderam ser alteradas (o estabelecimento precisa de ao menos um dono ativo).`);
    else toast.success(status === 'active' ? 'Usuários ativados' : 'Usuários desativados');
    setSelectedIds(new Set());
    team.reload();
  }

  // The person is created first; a failed photo upload keeps the user and only warns.
  async function createWithPhoto({ photo, ...input }: CreateMemberSubmit): Promise<void> {
    const created = await createStaff({ ...input, role: input.role as Role });
    if (!photo) return;
    try {
      await uploadStaffAvatar({ staffId: created.id, file: photo });
    } catch (caught) {
      toast.error(`Usuário criado, mas a foto não foi enviada: ${errorMessage(caught)}`);
    }
  }

  const handlePhoto = (member: StaffUser, result: ImageEditResult): Promise<void> => runSave(() => uploadStaffAvatar({ staffId: member.id, file: resultToFile(result, 'avatar') }), 'Foto atualizada');

  function renderCard(member: StaffUser): ReactNode {
    return <><span className="staff-name"><UserPhoto name={member.name} url={member.avatarUrl} /><strong>{member.name}</strong></span><small className="muted">{member.email} · {ROLE_LABEL[member.role]}</small><StatusChip member={member} /><button type="button" className="btn btn-secondary btn-small" onClick={() => setDialog({ kind: 'edit', member })}><Icon name="edit" />Editar</button></>;
  }

  const editing = dialog?.kind === 'edit' ? dialog.member : undefined;
  const liveEditing = editing ? (team.data ?? []).find((member) => member.id === editing.id) ?? editing : undefined;
  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem pode entrar no painel e o que cada perfil enxerga. O estabelecimento sempre tem ao menos um dono ativo." />
      <FilterBar searchId="staff-search" searchValue={listQuery.search} searchPlaceholder="Nome ou e-mail" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters || listQuery.multi.role.length + listQuery.multi.status.length > 0} onClear={listQuery.clear}
        actions={<button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'create' })}><Icon name="plus" />Novo usuário</button>}>
        <FilterField id="staff-role" label="Papel"><MultiSelectMenu id="staff-role" label="Papel" options={STAFF_ROLE_OPTIONS} values={listQuery.multi.role} onChange={(values) => listQuery.setMulti('role', values)} /></FilterField>
        <FilterField id="staff-status" label="Situação"><MultiSelectMenu id="staff-status" label="Situação" options={STAFF_STATUS_OPTIONS} values={listQuery.multi.status} onChange={(values) => listQuery.setMulti('status', values)} /></FilterField>
      </FilterBar>
      <BatchActionBar selectedCount={selectedIds.size} onClearSelection={() => setSelectedIds(new Set())}>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleBatchStatus('active')}><Icon name="check" />Ativar</button>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleBatchStatus('inactive')}><Icon name="close" />Desativar</button>
      </BatchActionBar>
      {team.isLoading && !team.data ? <LoadingState /> : null}
      {team.error && !team.data ? <ErrorState message={team.error} onRetry={team.reload} /> : null}
      {team.data && rows.length === 0 ? <EmptyState title="Nenhum usuário encontrado" hint="Mude a busca ou os filtros, ou limpe os filtros." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Usuários do painel" columns={COLUMNS} rows={rows} getRowId={(member) => member.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds} renderCard={renderCard} onRowOpen={(member) => setDialog({ kind: 'edit', member })} />
      ) : null}
      {team.data ? <PaginationBar pagination={{ total, page: listQuery.page, perPage: listQuery.perPage }} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
      {dialog?.kind === 'create' ? <CreateMemberDialog isSaving={isSaving} onClose={() => setDialog(undefined)} onSubmit={(input) => void runSave(() => createWithPhoto(input), 'Usuário criado')} /> : null}
      {liveEditing ? (
        <EditMemberDialog member={toProfile(liveEditing)} isSaving={isSaving} onClose={() => setDialog(undefined)}
          onSubmit={(input) => void update(liveEditing, { name: input.name, role: input.role as Role }, 'Usuário atualizado', true)}
          avatar={<StaffMemberActions.Photo member={liveEditing} isBusy={isSaving} onEdit={() => setDialog({ kind: 'photo', member: liveEditing })}
            onPick={(file) => void runSave(() => uploadStaffAvatar({ staffId: liveEditing.id, file }), 'Foto atualizada', false)} onRemove={() => void runSave(() => removeStaffAvatar(liveEditing.id), 'Foto removida', false)} />}
          extra={<><StaffMemberActions.Account member={liveEditing} isSelf={liveEditing.id === self?.id} isBusy={isSaving}
            onPassword={() => setDialog({ kind: 'password', member: liveEditing })} onUnlock={() => void update(liveEditing, { unlock: true }, 'Acesso desbloqueado')}
            onToggleStatus={() => void update(liveEditing, { status: liveEditing.status === 'active' ? 'inactive' : 'active' }, liveEditing.status === 'active' ? 'Usuário desativado' : 'Usuário ativado')} />
            {liveEditing.id === self?.id ? null : <StaffMemberActions.Recovery member={liveEditing} onRecover={(params) => recover(liveEditing, params)} />}</>} />
      ) : null}
      {dialog?.kind === 'password' ? <PasswordMemberDialog member={toProfile(dialog.member)} isSaving={isSaving} onClose={() => setDialog(undefined)} onSubmit={(password) => void runSave(() => resetStaffPassword(dialog.member.id, password), 'Senha redefinida')} /> : null}
      {dialog?.kind === 'photo' && dialog.member.avatarUrl ? <PhotoEditorDialog source={dialog.member.avatarUrl} use="avatar" maxOutputSide={AVATAR_SIDE_PIXELS} isSaving={isSaving} onSave={(result) => void handlePhoto(dialog.member, result)} onClose={() => setDialog({ kind: 'edit', member: dialog.member })} /> : null}
    </>
  );
}
