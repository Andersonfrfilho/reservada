// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

// Tags and internal notes live in the customer-module custom fields (no table of our own); the two fields are created in the catalog on first use.
const TAGS_FIELD = 'tags';
const NOTES_FIELD = 'internal_notes';
const TAG_SEPARATOR = ',';
const MAXIMUM_TAGS = 12;

const annotationsSchema = z.object({
  tags: z.array(z.string().trim().min(1).max(30).refine((tag) => !tag.includes(TAG_SEPARATOR), 'A etiqueta não pode ter vírgula')).max(MAXIMUM_TAGS),
  notes: z.string().trim().max(2000),
});

export function readAnnotations(attributes: unknown): { readonly tags: string[]; readonly notes: string } {
  const bag = (typeof attributes === 'object' && attributes !== null ? attributes : {}) as Record<string, unknown>;
  const tags = typeof bag[TAGS_FIELD] === 'string' ? (bag[TAGS_FIELD] as string).split(TAG_SEPARATOR).map((tag) => tag.trim()).filter(Boolean) : [];
  return { tags, notes: typeof bag[NOTES_FIELD] === 'string' ? (bag[NOTES_FIELD] as string) : '' };
}

async function ensureFieldsInCatalog(params: { readonly customers: CustomerModule; readonly tenantId: string; readonly actorId?: string | undefined }) {
  const { customers, tenantId, actorId } = params;
  const settings = await customers.useCases.getSettings.execute({ companyId: tenantId });
  const known = new Set(settings.fieldCatalog.map((field) => field.name));
  const missing = [{ name: TAGS_FIELD, label: 'Etiquetas', type: 'text' as const }, { name: NOTES_FIELD, label: 'Notas internas', type: 'text' as const }].filter((field) => !known.has(field.name));
  if (missing.length === 0) return settings;
  return customers.useCases.updateSettings.execute({
    companyId: tenantId, ...(actorId ? { actorUserId: actorId } : {}),
    input: { maskPhoneInList: settings.maskPhoneInList, documentCatalog: settings.documentCatalog.map((document) => ({ ...document })), fieldCatalog: [...settings.fieldCatalog.map((field) => ({ ...field })), ...missing] } as never,
  });
}

// Adds one tag to a customer without touching the others (the coupon campaign tags who asked for it); no-op when it is already there.
export async function addCustomerTag(params: { readonly customers: CustomerModule; readonly tenantId: string; readonly customerId: string; readonly tag: string }): Promise<void> {
  const { customers, tenantId } = params;
  const aggregate = await customers.repositories.customers.findById({ companyId: tenantId, id: params.customerId });
  if (!aggregate) throw new NotFoundError('Cliente');
  const attributes = (aggregate.customer.attributes ?? {}) as Record<string, unknown>;
  const { tags } = readAnnotations(attributes);
  if (tags.includes(params.tag) || tags.length >= MAXIMUM_TAGS) return;
  const settings = await ensureFieldsInCatalog({ customers, tenantId });
  await customers.useCases.updateCustomer.execute({
    companyId: tenantId, customerId: params.customerId, input: { attributes: { ...attributes, [TAGS_FIELD]: [...tags, params.tag].join(TAG_SEPARATOR) } } as never, settings,
  });
}

type AnnotationDependencies = { readonly customers: CustomerModule; readonly recordPath: string; readonly database: Database };

export function buildAnnotationRoutes(dependencies: AnnotationDependencies): RouteDefinition[] {
  const { customers, database } = dependencies;

  return [
    defineRoute({
      method: 'PUT', path: `${dependencies.recordPath}/annotations`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_WRITE, tag: 'Clientes', summary: 'Etiquetas e notas internas do cliente',
      bodySchema: annotationsSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const aggregate = await customers.repositories.customers.findById({ companyId: actor.tenantId, id: context.params['id'] ?? '' });
        if (!aggregate) throw new NotFoundError('Cliente');
        const settings = await ensureFieldsInCatalog({ customers, tenantId: actor.tenantId, actorId: actor.actorId });
        const tags = [...new Set(context.body.tags)];
        const { [TAGS_FIELD]: _tags, [NOTES_FIELD]: _notes, ...others } = (aggregate.customer.attributes ?? {}) as Record<string, unknown>;
        const attributes = { ...others, ...(tags.length > 0 ? { [TAGS_FIELD]: tags.join(TAG_SEPARATOR) } : {}), ...(context.body.notes ? { [NOTES_FIELD]: context.body.notes } : {}) };
        await customers.useCases.updateCustomer.execute({ companyId: actor.tenantId, customerId: aggregate.customer.id, input: { attributes } as never, settings });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.CUSTOMER_ANNOTATIONS_CHANGED,
          targetKind: 'customer', targetId: aggregate.customer.id, metadata: { tagCount: tags.length, hasNotes: context.body.notes.length > 0 } });
        return { data: { tags, notes: context.body.notes } };
      },
    }),
  ];
}
