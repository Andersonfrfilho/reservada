// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createCatalogRoutes, type CatalogModule } from '@adatechnology/catalog-module';
import type { UserModule } from '@adatechnology/user-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';

import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';

const BEARER_PREFIX = 'Bearer ';
const ADMIN_SCOPE = 'admin';
const PUBLIC_SCOPE = 'public';

// catalog-module's own routes (/v1/products, /v1/catalogs, /v1/sections) for products-ui. Every one of them needs
// a staff identity with catalog:manage. The Meta webhook routes stay unmounted.
export function buildCatalogHttp(params: { readonly catalog: CatalogModule; readonly userModule: UserModule }): ModuleFetchRouter {
  const routes = createCatalogRoutes({
    module: params.catalog,
    scopes: { read: [ADMIN_SCOPE], write: [ADMIN_SCOPE] },
  }).filter((route) => route.scope !== PUBLIC_SCOPE);
  return createModuleFetchRouter({
    routes,
    basePath: '/v1',
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        // Only roles with catalog:manage get the admin scope; the others get no identity.
        if (!hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.CATALOG_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [ADMIN_SCOPE] };
      },
    },
  });
}
