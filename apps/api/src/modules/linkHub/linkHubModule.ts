// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createLinkHubModule, createLinkHubRoutes, type LinkHubModule } from '@adatechnology/link-hub-module';
import { createModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { UserModule } from '@adatechnology/user-module';

import type { Database } from '@/infra/database/connection';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';

const BEARER_PREFIX = 'Bearer ';
const ADMIN_SCOPE = 'admin';
export const LINK_HUB_BASE_PATH = '/v1/link-hub';
const CLICK_PATH = /^\/v1\/link-hub\/public\/links\/[^/]+\/clicks$/;
// A visitor taps a few links; this only stops a script from inflating the counters.
const CLICK_LIMIT = { limit: 30, windowMs: 60_000 } as const;
const PUBLIC_LIMIT = { limit: 120, windowMs: 60_000 } as const;

type ModuleHttp = {
  readonly match: (request: Request) => boolean;
  readonly handle: (request: Request, options: { readonly ip: string }) => Promise<Response>;
};

export function createReservadaLinkHubModule(database: Database): LinkHubModule {
  return createLinkHubModule({ db: database, config: { adminScopes: [ADMIN_SCOPE] } });
}

// /v1/link-hub/links* for staff with content:manage (owner and manager); /v1/link-hub/public/* is the default tenant's page.
export function buildLinkHubHttp(params: {
  readonly linkHub: LinkHubModule;
  readonly userModule: UserModule;
  readonly tenantsService: TenantsService;
  readonly defaultTenantSlug: string;
}): ModuleHttp {
  let defaultTenantId: string | undefined;
  const router = createModuleFetchRouter({
    routes: createLinkHubRoutes({
      module: params.linkHub,
      publicCompanyResolver: {
        resolve: async () => {
          defaultTenantId ??= (await params.tenantsService.findBySlugOrUndefined(params.defaultTenantSlug))?.id;
          return defaultTenantId;
        },
      },
    }),
    basePath: LINK_HUB_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        if (!hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.CONTENT_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [ADMIN_SCOPE] };
      },
    },
  });
  const clickLimiter = createRateLimiter(CLICK_LIMIT);
  const publicLimiter = createRateLimiter(PUBLIC_LIMIT);
  return {
    match: (request) => router.match(request),
    handle: async (request, options) => {
      const { pathname } = new URL(request.url);
      if (CLICK_PATH.test(pathname)) clickLimiter.consume(options.ip);
      else if (pathname.startsWith(`${LINK_HUB_BASE_PATH}/public/`)) publicLimiter.consume(options.ip);
      return router.handle(request, options);
    },
  };
}
