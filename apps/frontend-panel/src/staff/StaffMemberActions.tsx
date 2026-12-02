// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { StaffAccountRecoveryPanel, type RecoverAccountParams } from '@adatechnology/user-ui';
import type { ReactNode } from 'react';

import type { StaffUser } from '@/api/types';
import { PANEL_ACCOUNT_CONTROLS } from '@/ui/AccountControls';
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

const RECOVERY_LABELS = {
  recoveryTitle: 'Recuperar o acesso',
  recoveryIdentityConfirmed: 'Conferi a identidade da pessoa fora do sistema',
  recoveryNewEmail: 'Novo e-mail do acesso',
  recoverySubmit: 'Trocar e-mail e enviar link de senha',
  recoveryUnlock: 'Destravar acesso',
  recoveryLocked: 'Acesso bloqueado por tentativas de entrada',
  recoveryDone: 'Feito. O link de nova senha foi para o endereço novo e as sessões antigas foram encerradas.',
} as const;

type RecoveryProps = { readonly member: StaffUser; readonly onRecover: (params: RecoverAccountParams) => Promise<void> };

// For who lost the e-mail and the phone: the owner checks the identity off-line, swaps the e-mail and the person creates a new password.
function Recovery({ member, onRecover }: RecoveryProps): ReactNode {
  return (
    <div className="account-recovery sdk-panel">
      <StaffAccountRecoveryPanel
        account={{ isEmailVerified: member.isEmailVerified, isPhoneVerified: member.isPhoneVerified, isLocked: member.isLocked, reservationCodes: [] }}
        onRecover={onRecover} labels={RECOVERY_LABELS} controls={PANEL_ACCOUNT_CONTROLS}
      />
    </div>
  );
}

export const StaffMemberActions = { Photo, Account, Recovery };
