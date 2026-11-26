// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { StaffUser } from '@/api/types';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { UserPhoto } from '@/ui/UserPhoto';

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

type PhotoProps = { readonly member: StaffUser; readonly isBusy: boolean; readonly onEdit: () => void; readonly onPick: (file: File) => void; readonly onRemove: () => void };

function Photo({ member, isBusy, onEdit, onPick, onRemove }: PhotoProps): ReactNode {
  return (
    <div className="staff-photo">
      <UserPhoto name={member.name} url={member.avatarUrl} className="user-avatar is-large" />
      <div className="page-actions">
        <FilePicker label={member.avatarUrl ? 'Trocar foto' : 'Escolher foto'} accept={PHOTO_TYPES} isDisabled={isBusy} onPick={onPick} />
        {member.avatarUrl ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={onEdit}><Icon name="edit" />Editar foto</button> : null}
        {member.avatarUrl ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={onRemove}><Icon name="trash" />Remover</button> : null}
      </div>
    </div>
  );
}

type AccountProps = { readonly member: StaffUser; readonly isSelf: boolean; readonly isBusy: boolean; readonly onPassword: () => void; readonly onUnlock: () => void; readonly onToggleStatus: () => void };

function Account({ member, isSelf, isBusy, onPassword, onUnlock, onToggleStatus }: AccountProps): ReactNode {
  const isActive = member.status === 'active';
  return (
    <div className="staff-account page-actions">
      <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={onPassword}>Redefinir senha</button>
      {member.isLocked ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={onUnlock}>Desbloquear acesso</button> : null}
      {isSelf ? null : <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={onToggleStatus}><Icon name={isActive ? 'close' : 'check'} />{isActive ? 'Desativar' : 'Ativar'}</button>}
    </div>
  );
}

export const StaffMemberActions = { Photo, Account };
