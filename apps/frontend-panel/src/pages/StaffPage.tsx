// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { TeamWorkspace, type UserLabels } from '@adatechnology/user-ui';

import { renderRoleField } from '@/staff/renderRoleField';
import { TEAM_ROLES, teamApi } from '@/staff/teamApi';
import { PageHeader } from '@/ui/PageHeader';

const AVATAR_SIDE_PIXELS = 512;

const TEAM_LABELS: Partial<UserLabels> = {
  teamSetPassword: 'Redefinir senha',
  teamSetPasswordSubmit: 'Redefinir senha',
  teamPasswordSet: 'Senha redefinida',
  teamNewPasswordHint: 'Combine com a pessoa. As sessões abertas dela são encerradas e ela entra de novo com esta senha.',
};

export function StaffPage(): ReactNode {
  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem pode entrar no painel e o que cada perfil enxerga. O estabelecimento sempre tem ao menos um dono ativo." />
      <div className="sdk-panel"><TeamWorkspace api={teamApi} roles={TEAM_ROLES} labels={TEAM_LABELS} renderRoleField={renderRoleField} avatarSquareSize={AVATAR_SIDE_PIXELS} /></div>
    </>
  );
}
