// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorPort, ContentHooks, ContentSettings, ContentImageStoragePort } from '@adatechnology/content-contracts';
import { createContentModule, createContentRoutes, type ContentModule } from '@adatechnology/content-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { UserModule } from '@adatechnology/user-module';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { PRODUCT_IMAGE_PATH, ProductImagesStore } from '@/modules/catalog/productImages';
import { joinSitePath } from '@/modules/site/sitePath';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';

import { applyCommunityAudit } from './communityAudit';
import { applyCommunityRateLimits } from './communityRateLimit';
import { applyContentAdminAudit } from './contentAdminAudit';

const BEARER_PREFIX = 'Bearer ';
const ADMIN_SCOPE = 'admin';
export const CONTENT_BASE_PATH = '/v1/content';
// Guest-area cookie is scoped to /v1/public, so the browser only sends it to the community routes mounted here.
export const COMMUNITY_PUBLIC_BASE_PATH = '/v1/public/content';
const COMMUNITY_PATH_PREFIX = '/community/';
export const NEWS_BASE_PATH = '/novidades';
export const NEWS_POST_PATH_TEMPLATE = `${NEWS_BASE_PATH}/{shortId}-{slug}`;
const NEWS_TITLE = 'Novidades';

// Covers use the catalog's photo store (bytes in Postgres, no bucket). The port only carries the key
// `content/posts/<companyId>/<file>`, so the tenant comes from it.
class CoverImageStorage implements ContentImageStoragePort {
  constructor(private readonly images: ProductImagesStore, private readonly publicBaseUrl: string) {}

  async upload(params: { readonly buffer: Uint8Array; readonly mimeType: string; readonly key: string }): Promise<{ url: string; key: string }> {
    const tenantId = params.key.split('/').at(-2) ?? '';
    const saved = await this.images.save({ tenantId, bytes: params.buffer });
    // The post schema only accepts absolute http(s) cover URLs.
    return { url: `${this.publicBaseUrl}${PRODUCT_IMAGE_PATH}/${saved.key}`, key: saved.key };
  }
}

export function createReservadaContentModule(params: { readonly database: Database; readonly environment: Environment; readonly communityAuthor?: CommunityAuthorPort; readonly hooks?: ContentHooks }): ContentModule {
  const publicBaseUrl = params.environment.PUBLIC_BASE_URL.replace(/\/$/, '');
  return createContentModule({
    db: params.database,
    config: {
      adminScopes: [ADMIN_SCOPE],
      feed: { siteUrl: publicBaseUrl, title: NEWS_TITLE, language: 'pt-BR', postPathTemplate: joinSitePath({ basePath: params.environment.SITE_BASE_PATH, path: NEWS_POST_PATH_TEMPLATE }) },
    },
    ...(params.hooks ? { hooks: params.hooks } : {}),
    providers: {
      imageStorage: new CoverImageStorage(new ProductImagesStore(params.database), publicBaseUrl),
      ...(params.communityAuthor ? { communityAuthor: params.communityAuthor } : {}),
    },
  });
}

async function loadSettingsOrThrow(content: ContentModule, target: { readonly companyId: string }): Promise<ContentSettings> {
  const settings = await content.useCases.getContentSettings?.execute(target);
  if (!settings) throw new Error('content settings are not available without the community author port');
  return settings;
}

// /v1/content/posts* only for staff with content:manage (owner and manager); /v1/content/public/* is the news of the default tenant.
export function buildContentHttp(params: {
  readonly content: ContentModule;
  readonly userModule: UserModule;
  readonly tenantsService: TenantsService;
  readonly defaultTenantSlug: string;
  readonly communityAuthor?: CommunityAuthorPort;
  readonly database: Database;
}): ModuleFetchRouter {
  let defaultTenantId: string | undefined;
  const routes = createContentRoutes({
    module: params.content,
    publicCompanyResolver: {
      resolve: async () => {
        defaultTenantId ??= (await params.tenantsService.findBySlugOrUndefined(params.defaultTenantSlug))?.id;
        return defaultTenantId;
      },
    },
  });
  const adminAuditedRoutes = applyContentAdminAudit({ routes, database: params.database, loadSettings: (target) => loadSettingsOrThrow(params.content, target) });
  const rateLimitedRoutes = params.communityAuthor ? applyCommunityRateLimits({ routes: adminAuditedRoutes, communityAuthor: params.communityAuthor }) : adminAuditedRoutes;
  const limitedRoutes = params.communityAuthor
    ? applyCommunityAudit({ routes: rateLimitedRoutes, database: params.database, communityAuthor: params.communityAuthor, loadPost: (post) => params.content.useCases.getPost.execute(post) })
    : rateLimitedRoutes;
  const staffRouter = createModuleFetchRouter({
    routes: limitedRoutes,
    basePath: CONTENT_BASE_PATH,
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
  // Same handlers (and the same limiters) under the guest cookie path; the session comes from the port, not from an auth resolver.
  const communityRouter = createModuleFetchRouter({
    routes: limitedRoutes.filter((route) => route.path.startsWith(COMMUNITY_PATH_PREFIX)),
    basePath: COMMUNITY_PUBLIC_BASE_PATH,
  });
  return {
    routes: [...staffRouter.routes, ...communityRouter.routes],
    match: (request) => staffRouter.match(request) || communityRouter.match(request),
    handle: (request, options) => (communityRouter.match(request) ? communityRouter.handle(request, options) : staffRouter.handle(request, options)),
  };
}
