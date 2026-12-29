// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CatalogModule } from '@adatechnology/catalog-module';
import type { StockLevelPort } from '@adatechnology/recipe-contracts';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import { createRecipeModule, createRecipeRoutes, type RecipeModule } from '@adatechnology/recipe-module';
import type { UserModule } from '@adatechnology/user-module';

import type { Database } from '@/infra/database/connection';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import { createLogger } from '@/shared/logging/logger';

import { RECIPES_BASE_PATH, RECIPES_READ_SCOPE, RECIPES_WRITE_SCOPE } from './recipes.constant';

const BEARER_PREFIX = 'Bearer ';
const logger = createLogger('recipes');

// Module without the catalog check (tenant pack, demo data): the dishes may not exist yet when the recipes are written.
export function createBareRecipeModule(database: Database): RecipeModule {
  return createRecipeModule({ db: database, config: { scopes: { read: [RECIPES_READ_SCOPE], write: [RECIPES_WRITE_SCOPE] } }, providers: { logger } });
}

// Recipes hang from the products of the catalog: a recipe for something that is not a product of the company is refused.
export function createReservadaRecipeModule(params: { readonly database: Database; readonly catalog: CatalogModule; readonly stockLevels?: StockLevelPort }): RecipeModule {
  const { database, catalog } = params;
  return createRecipeModule({
    db: database,
    config: { scopes: { read: [RECIPES_READ_SCOPE], write: [RECIPES_WRITE_SCOPE] } },
    providers: {
      logger,
      ...(params.stockLevels ? { stockLevels: params.stockLevels } : {}),
      productReference: {
        findExisting: async ({ companyId, productIds }) => {
          const found = await Promise.all(productIds.map((id) => catalog.useCases.getProduct.execute({ companyId, id }).then(() => id, () => undefined)));
          return found.filter((id): id is string => id !== undefined);
        },
      },
    },
    hooks: {
      onExported: (event) => recordAudit({
        executor: database, tenantId: event.companyId, actorId: event.actorId, action: AUDIT_ACTION.LIST_EXPORTED, targetKind: 'export',
        metadata: { area: `recipes-${event.kind}`, format: event.format, scope: 'all', rowCount: event.rowCount },
      }),
    },
  });
}

// `/v1/recipes/*`: the module's own routes, for the staff that manages the catalog (owner and manager). The company always comes from the token.
export function buildRecipesHttp(params: { readonly recipes: RecipeModule; readonly userModule: UserModule }): ModuleFetchRouter {
  return createModuleFetchRouter({
    routes: createRecipeRoutes({ module: params.recipes }),
    basePath: RECIPES_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId || !hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.CATALOG_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [RECIPES_READ_SCOPE, RECIPES_WRITE_SCOPE] };
      },
    },
  });
}
