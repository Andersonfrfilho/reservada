// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';
import { TeamWorkspace, type UserLabels } from '@adatechnology/user-ui';

import { NewPasswordDialog } from '@/staff/NewPasswordDialog';
import { TEAM_ROLES, createTeamApi } from '@/staff/teamApi';
import { PageHeader } from '@/ui/PageHeader';

const TEAM_LABELS: Partial<UserLabels> = { teamSendPasswordReset: 'Redefinir senha', teamPasswordResetSent: 'Senha redefinida' };

export function StaffPage(): ReactNode {
  const [pendingAnswer, setPendingAnswer] = useState<((password: string | undefined) => void) | undefined>();
  const api = useMemo(() => createTeamApi(() => new Promise((resolve) => setPendingAnswer(() => resolve))), []);

  function handleAnswer(password: string | undefined): void {
    pendingAnswer?.(password);
    setPendingAnswer(undefined);
  }

  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem pode entrar no painel e o que cada perfil enxerga. O sítio sempre tem ao menos um dono ativo." />
      <div className="sdk-panel"><TeamWorkspace api={api} roles={TEAM_ROLES} labels={TEAM_LABELS} /></div>
      {pendingAnswer ? <NewPasswordDialog onSubmit={handleAnswer} onCancel={() => handleAnswer(undefined)} /> : null}
    </>
  );
}
