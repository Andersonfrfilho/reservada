// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { TeamWorkspace } from '@adatechnology/user-ui';

import { TEAM_ROLES, teamApi } from '@/staff/teamApi';
import { PageHeader } from '@/ui/PageHeader';

export function StaffPage(): ReactNode {
  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem pode entrar no painel e o que cada perfil enxerga. O sítio sempre tem ao menos um dono ativo." />
      <div className="sdk-panel"><TeamWorkspace api={teamApi} roles={TEAM_ROLES} /></div>
    </>
  );
}
