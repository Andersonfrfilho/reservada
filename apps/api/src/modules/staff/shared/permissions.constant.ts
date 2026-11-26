// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const STAFF_ROLE = {
  OWNER: 'owner',
  MANAGER: 'manager',
  FRONT_DESK: 'front_desk',
} as const;
export type StaffRole = (typeof STAFF_ROLE)[keyof typeof STAFF_ROLE];
export const STAFF_ROLES = Object.values(STAFF_ROLE);

export const STAFF_STATUS = { ACTIVE: 'active', INACTIVE: 'inactive' } as const;
export type StaffStatus = (typeof STAFF_STATUS)[keyof typeof STAFF_STATUS];

export const PERMISSION = {
  CONVERSATIONS_MANAGE: 'conversations:manage',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_WRITE: 'customers:write',
  RESERVATIONS_MANAGE: 'reservations:manage',
  ORDERS_MANAGE: 'orders:manage',
  CATALOG_READ: 'catalog:read',
  CATALOG_MANAGE: 'catalog:manage',
  CONTENT_MANAGE: 'content:manage',
  BOT_MANAGE: 'bot:manage',
  SETTINGS_MANAGE: 'settings:manage',
  COMPANY_MANAGE: 'company:manage',
  STAFF_MANAGE: 'staff:manage',
  AUDIT_READ: 'audit:read',
  SIMULATOR_USE: 'simulator:use',
} as const;
export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION];

const FRONT_DESK_PERMISSIONS: readonly Permission[] = [
  PERMISSION.CONVERSATIONS_MANAGE,
  PERMISSION.CUSTOMERS_READ,
  PERMISSION.RESERVATIONS_MANAGE,
  PERMISSION.ORDERS_MANAGE,
  PERMISSION.CATALOG_READ,
  PERMISSION.SIMULATOR_USE,
];

const MANAGER_PERMISSIONS: readonly Permission[] = [
  ...FRONT_DESK_PERMISSIONS,
  PERMISSION.CUSTOMERS_WRITE,
  PERMISSION.CATALOG_MANAGE,
  PERMISSION.CONTENT_MANAGE,
  PERMISSION.BOT_MANAGE,
  PERMISSION.SETTINGS_MANAGE,
  PERMISSION.AUDIT_READ,
];

export const ROLE_PERMISSIONS: Readonly<Record<StaffRole, ReadonlySet<Permission>>> = {
  owner: new Set(Object.values(PERMISSION)),
  manager: new Set(MANAGER_PERMISSIONS),
  front_desk: new Set(FRONT_DESK_PERMISSIONS),
};

export function hasPermission(params: { readonly role: StaffRole; readonly permission: Permission }): boolean {
  return ROLE_PERMISSIONS[params.role].has(params.permission);
}
