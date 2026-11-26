// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TeamApi, TeamRoleOption, UserProfile } from '@adatechnology/user-ui';

import { createStaff, listStaff, resetStaffPassword, updateStaff } from '@/api/botApi';
import type { Role, StaffUser } from '@/api/types';
import { ROLE_LABEL } from '@/lib/labels';

const ROLES: readonly Role[] = ['owner', 'manager', 'front_desk'];

export const TEAM_ROLES: readonly TeamRoleOption[] = ROLES.map((role) => ({
  value: role, label: ROLE_LABEL[role], tone: role === 'owner' ? 'accent' : 'neutral',
}));

const toRole = (role: string): Role => (ROLES as readonly string[]).includes(role) ? (role as Role) : 'front_desk';

function toProfile(user: StaffUser): UserProfile {
  return {
    id: user.id, email: user.email, name: user.name, role: user.role, isActive: user.status === 'active',
    ...(user.lastLoginAt ? { lastSeenAt: user.lastLoginAt } : {}),
    // The API only says whether the account is locked; the screen needs a date to show the unlock action.
    ...(user.isLocked ? { lockedUntil: new Date().toISOString() } : {}),
  };
}

export type AskNewPassword = (userId: string) => Promise<string | undefined>;

// The team screen of `@adatechnology/user-ui` over /v1/staff (user-module behind it, last-owner rule in the API).
// The screen's "send password reset" action sends no e-mail here: the owner types the new password in `askNewPassword`.
export const createTeamApi = (askNewPassword: AskNewPassword): TeamApi => ({
  listTeam: async ({ page, pageSize }) => {
    const team = await listStaff();
    const start = (page - 1) * pageSize;
    return { items: team.slice(start, start + pageSize).map(toProfile), total: team.length, page, pageSize };
  },
  createTeamMember: async (input) => toProfile(await createStaff({ ...input, role: toRole(input.role) })),
  updateTeamMember: async (userId, input) => toProfile(await updateStaff(userId, { name: input.name, role: toRole(input.role) })),
  setTeamMemberActive: async (userId, isActive) => toProfile(await updateStaff(userId, { status: isActive ? 'active' : 'inactive' })),
  unlockTeamMember: async (userId) => toProfile(await updateStaff(userId, { unlock: true })),
  sendPasswordReset: async (userId) => {
    const password = await askNewPassword(userId);
    if (!password) throw new Error('Redefinição cancelada.');
    await resetStaffPassword(userId, password);
  },
});
