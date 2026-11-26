// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { DEFAULT_USER_LABELS, TeamMemberEditForm, TeamMemberForm, TeamMemberPasswordForm, type UserLabels, type UserProfile } from '@adatechnology/user-ui';

import { renderRoleField } from '@/staff/renderRoleField';
import { TEAM_ROLES } from '@/staff/teamApi';
import { Modal } from '@/ui/Modal';

const TEAM_LABELS: UserLabels = {
  ...DEFAULT_USER_LABELS,
  teamSetPassword: 'Redefinir senha',
  teamSetPasswordSubmit: 'Redefinir senha',
  teamPasswordSet: 'Senha redefinida',
  teamNewPasswordHint: 'Combine com a pessoa. As sessões abertas dela são encerradas e ela entra de novo com esta senha.',
};

type CreateInput = { readonly name: string; readonly email: string; readonly password: string; readonly role: string };

export function CreateMemberDialog({ isSaving, onSubmit, onClose }: { readonly isSaving: boolean; readonly onSubmit: (input: CreateInput) => void; readonly onClose: () => void }): ReactNode {
  return (
    <Modal title="Novo usuário" onClose={onClose}>
      <div className="sdk-panel"><TeamMemberForm labels={TEAM_LABELS} roles={TEAM_ROLES} renderRoleField={renderRoleField} saving={isSaving} onSubmit={onSubmit} onCancel={onClose} /></div>
    </Modal>
  );
}

type EditMemberDialogProps = {
  readonly member: UserProfile;
  readonly isSaving: boolean;
  readonly avatar: ReactNode;
  readonly extra: ReactNode;
  readonly onSubmit: (input: { readonly name: string; readonly role: string }) => void;
  readonly onClose: () => void;
};

export function EditMemberDialog({ member, isSaving, avatar, extra, onSubmit, onClose }: EditMemberDialogProps): ReactNode {
  return (
    <Modal title="Editar usuário" onClose={onClose}>
      <div className="sdk-panel"><TeamMemberEditForm member={member} roles={TEAM_ROLES} renderRoleField={renderRoleField} labels={TEAM_LABELS} saving={isSaving} avatar={avatar} onSubmit={onSubmit} onCancel={onClose} /></div>
      {extra}
    </Modal>
  );
}

type PasswordDialogProps = { readonly member: UserProfile; readonly isSaving: boolean; readonly onSubmit: (password: string) => void; readonly onClose: () => void };

export function PasswordMemberDialog({ member, isSaving, onSubmit, onClose }: PasswordDialogProps): ReactNode {
  return (
    <Modal title="Redefinir senha" onClose={onClose}>
      <div className="sdk-panel"><TeamMemberPasswordForm member={member} labels={TEAM_LABELS} saving={isSaving} onSubmit={onSubmit} onCancel={onClose} /></div>
    </Modal>
  );
}

