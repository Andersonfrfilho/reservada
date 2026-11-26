// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StaffUser } from '@/api/types';
import type { SortDirection } from '@/hooks/useListQuery';
import { ROLE_LABEL } from '@/lib/labels';

export const STAFF_SORTABLE_COLUMNS = ['name', 'email', 'role', 'status', 'lastLoginAt'];

export const STAFF_STATUS_OPTIONS = [
  { id: 'active', label: 'Ativo' },
  { id: 'inactive', label: 'Inativo' },
  { id: 'locked', label: 'Bloqueado' },
] as const;

export const STAFF_ROLE_OPTIONS = (['owner', 'manager', 'front_desk'] as const).map((role) => ({ id: role, label: ROLE_LABEL[role] }));

export type StaffListQuery = {
  readonly search: string;
  readonly roles: readonly string[];
  readonly statuses: readonly string[];
  readonly sortBy: string | undefined;
  readonly sortDirection: SortDirection | undefined;
  readonly page: number;
  readonly perPage: number;
};

export type StaffStatusKey = (typeof STAFF_STATUS_OPTIONS)[number]['id'];

export function statusOf(member: StaffUser): StaffStatusKey {
  if (member.status === 'inactive') return 'inactive';
  return member.isLocked ? 'locked' : 'active';
}

const fold = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function sortValue(member: StaffUser, column: string): string {
  if (column === 'role') return ROLE_LABEL[member.role];
  if (column === 'status') return statusOf(member);
  if (column === 'lastLoginAt') return member.lastLoginAt ?? '';
  return column === 'email' ? member.email : member.name;
}

// The team is small and the API returns all of it, so search, filters, sort and pages are computed here.
export function queryStaff(team: readonly StaffUser[], query: StaffListQuery): { readonly rows: StaffUser[]; readonly total: number } {
  const needle = fold(query.search.trim());
  const matches = team.filter((member) => (
    (needle === '' || fold(`${member.name} ${member.email}`).includes(needle))
    && (query.roles.length === 0 || query.roles.includes(member.role))
    && (query.statuses.length === 0 || query.statuses.includes(statusOf(member)))
  ));
  const sortBy = query.sortBy;
  const direction = query.sortDirection === 'desc' ? -1 : 1;
  const sorted = sortBy === undefined ? matches : [...matches].sort((left, right) => direction * sortValue(left, sortBy).localeCompare(sortValue(right, sortBy), 'pt-BR'));
  const start = (query.page - 1) * query.perPage;
  return { rows: sorted.slice(start, start + query.perPage), total: sorted.length };
}
