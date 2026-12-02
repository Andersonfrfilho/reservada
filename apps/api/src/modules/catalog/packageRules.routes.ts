// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import type { BookableResourcesService } from './bookableResources.service';
import { packageDetailsSchema } from './packageDetails.schema';
import type { PackagesService } from './packages.service';

const TAG = 'Pacotes: regras e unidades';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nameSchema = z.string().trim().min(1).max(160);

// A malformed id is a missing resource (404), never a server error.
function idParam(value: string | undefined, resource: string): string {
  if (value === undefined || !UUID_PATTERN.test(value)) throw new NotFoundError(resource);
  return value;
}

export type PackageRulesRoutesDependencies = {
  readonly packagesService: PackagesService;
  readonly resourcesService: BookableResourcesService;
};

const packageRulesBodySchema = z.object({
  details: packageDetailsSchema,
  resourceIds: z.array(z.string().uuid()).max(50).default([]),
  holdsCheckoutDay: z.boolean().default(false),
});

// Panel editor of the package rules (spec 006): booking rules, prices, content and the units (bookable spaces) each
// package occupies. The rest of the package (name, price, photo) stays on the catalog-module routes.
export function buildPackageRulesRoutes(dependencies: PackageRulesRoutesDependencies): RouteDefinition[] {
  const { packagesService, resourcesService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/package-rules', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG,
      summary: 'Pacotes com regras, conteúdo e unidades ocupadas',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const [packages, links, resources] = await Promise.all([
          packagesService.list({ tenantId }), resourcesService.linksByPackage(tenantId), resourcesService.list(tenantId),
        ]);
        return { data: {
          packages: packages.map((item) => ({ ...item, resourceIds: links.get(item.id)?.resourceIds ?? [], holdsCheckoutDay: links.get(item.id)?.holdsCheckoutDay ?? false })),
          resources,
        } };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/package-rules/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG,
      summary: 'Salvar regras, conteúdo e unidades de um pacote', bodySchema: packageRulesBodySchema,
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const packageId = idParam(context.params['id'], 'Pacote');
        await packagesService.findById({ tenantId, packageId });
        // Links first: a conflict (409) leaves the rules as they were.
        await resourcesService.setPackageLinks({ tenantId, packageId, links: { resourceIds: context.body.resourceIds, holdsCheckoutDay: context.body.holdsCheckoutDay } });
        await packagesService.update({ tenantId, packageId, changes: { details: context.body.details } });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/units', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Unidades (espaços reserváveis)',
      handler: async (context) => ({ data: await resourcesService.list(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/units', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Criar unidade',
      bodySchema: z.object({ name: nameSchema }),
      handler: async (context) => ({ status: 201, data: await resourcesService.create({ tenantId: actorOf(context).tenantId, name: context.body.name }) }),
    }),
    defineRoute({
      method: 'PATCH', path: '/v1/units/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Renomear unidade',
      bodySchema: z.object({ name: nameSchema }),
      handler: async (context) => {
        await resourcesService.rename({ tenantId: actorOf(context).tenantId, resourceId: idParam(context.params['id'], 'Unidade'), name: context.body.name });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/units/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Remover unidade',
      handler: async (context) => {
        await resourcesService.remove({ tenantId: actorOf(context).tenantId, resourceId: idParam(context.params['id'], 'Unidade') });
        return { status: 204 };
      },
    }),
  ];
}
