// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CUSTOMER_SCOPE, createCustomerModule, createCustomerRoutes, type CustomerModule } from '@adatechnology/customer-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { UserModule } from '@adatechnology/user-module';

import type { Database } from '@/infra/database/connection';
import { PERMISSION, STAFF_ROLE, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';

import { maskCustomerDocuments } from './customerDocumentMask';

const BEARER_PREFIX = 'Bearer ';
const COUNTRY_CODE = '55';
export const CUSTOMERS_BASE_PATH = '/v1/clients';

export function createReservadaCustomerModule(database: Database): CustomerModule {
  // `multi`: one registry per tenant (companyId = tenant id). No document is encrypted: the product keeps no CPF of its own.
  return createCustomerModule({ db: database, config: { tenancy: { mode: 'multi' }, defaultCountryCode: COUNTRY_CODE } });
}

// Reading is for the whole team (customers:read); writing for owner and manager (customers:write); the field catalog and the phone mask only for the owner.
function scopesOf(role: ReturnType<typeof toStaffRole>): string[] {
  if (!hasPermission({ role, permission: PERMISSION.CUSTOMERS_READ })) return [];
  const scopes: string[] = [CUSTOMER_SCOPE.READ];
  if (hasPermission({ role, permission: PERMISSION.CUSTOMERS_WRITE })) scopes.push(CUSTOMER_SCOPE.WRITE);
  if (role === STAFF_ROLE.OWNER) scopes.push(CUSTOMER_SCOPE.ADMIN);
  return scopes;
}

export function buildCustomersHttp(params: { readonly customers: CustomerModule; readonly userModule: UserModule }): ModuleFetchRouter {
  const routes = createCustomerRoutes({ module: params.customers }).map((route) => (
    route.operationId === 'getCustomer' ? { ...route, handler: maskCustomerDocuments(route.handler) } : route
  ));
  return createModuleFetchRouter({
    routes,
    basePath: CUSTOMERS_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        const scopes = scopesOf(toStaffRole(claims.role));
        return scopes.length > 0 ? { companyId: claims.companyId, userId: claims.sub, scopes } : undefined;
      },
    },
  });
}
