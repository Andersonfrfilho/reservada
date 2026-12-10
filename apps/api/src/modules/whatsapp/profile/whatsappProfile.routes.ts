// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit, type AuditAction } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import { MetaProfileError, type MetaProfileGateway } from './metaProfileGateway';
import { readProfilePhoto } from './profileImage';

const TAG = 'WhatsApp';
const PATH = '/v1/whatsapp/profile';
const writeLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

// The categories WhatsApp shows under the name (Meta's `vertical` list).
export const WHATSAPP_VERTICALS = ['OTHER', 'AUTO', 'BEAUTY', 'APPAREL', 'EDU', 'ENTERTAIN', 'EVENT_PLAN', 'FINANCE', 'GROCERY', 'GOVT', 'HOTEL', 'HEALTH', 'NONPROFIT', 'PROF_SERVICES', 'RETAIL', 'TRAVEL', 'RESTAURANT'] as const;

const profileSchema = z.object({
  about: z.string().trim().max(139, 'O recado tem no máximo 139 caracteres'),
  description: z.string().trim().max(512, 'A descrição tem no máximo 512 caracteres'),
  address: z.string().trim().max(256, 'O endereço tem no máximo 256 caracteres'),
  email: z.union([z.literal(''), z.string().trim().email('E-mail inválido').max(128)]),
  websites: z.array(z.string().trim().url('Endereço inválido').startsWith('https://', 'Use um endereço https://').max(256)).max(2, 'No máximo 2 sites'),
  vertical: z.enum(WHATSAPP_VERTICALS),
});
const displayNameSchema = z.object({ name: z.string().trim().min(3, 'O nome tem ao menos 3 letras').max(75) });

class WhatsAppProfileUnavailableError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.WHATSAPP_PROFILE_UNAVAILABLE, message, status: 409 });
  }
}

class WhatsAppProfileRefusedError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.WHATSAPP_PROFILE_REFUSED, message, status: 422 });
  }
}

async function translate<TResult>(work: () => Promise<TResult>): Promise<TResult> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof MetaProfileError) throw error.status === 0 || error.status >= 500 ? new WhatsAppProfileUnavailableError(error.description) : new WhatsAppProfileRefusedError(error.description);
    throw error;
  }
}

// WhatsApp > Conexão > Perfil: photo, "recado", description, address, e-mail, sites and category go live at once; the name is a request Meta reviews.
export function buildWhatsAppProfileRoutes(dependencies: { readonly database: Database; readonly gateway: MetaProfileGateway | undefined }): RouteDefinition[] {
  const { database } = dependencies;
  const permission = PERMISSION.BOT_MANAGE;
  const gatewayOrFail = (): MetaProfileGateway => {
    if (!dependencies.gateway) throw new WhatsAppProfileUnavailableError('O perfil só pode ser editado com o número oficial ligado (modo de teste não tem perfil)');
    return dependencies.gateway;
  };
  const audit = (actor: ReturnType<typeof actorOf>, action: AuditAction, metadata: Record<string, unknown>) => recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action, targetKind: 'company', targetId: actor.tenantId, metadata });
  return [
    defineRoute({ method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Perfil do WhatsApp oficial: foto, recado, descrição e nome exibido',
      handler: async () => {
        if (!dependencies.gateway) return { data: { isAvailable: false, profile: null, name: null } };
        const gateway = dependencies.gateway;
        const [profile, name] = await translate(() => Promise.all([gateway.profile(), gateway.displayName()]));
        return { data: { isAvailable: true, profile, name } };
      } }),
    defineRoute({ method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar recado, descrição, endereço, e-mail, sites e categoria', bodySchema: profileSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        writeLimiter.consume(actor.actorId);
        const gateway = gatewayOrFail();
        await translate(() => gateway.updateProfile(context.body));
        await audit(actor, AUDIT_ACTION.WHATSAPP_PROFILE_CHANGED, { fields: Object.keys(context.body) });
        return { data: await translate(() => gateway.profile()) };
      } }),
    defineRoute({ method: 'PUT', path: `${PATH}/photo`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true, summary: 'Trocar a foto do WhatsApp (JPG ou PNG, até 5 MB, campo "file")',
      handler: async (context) => {
        const actor = actorOf(context);
        writeLimiter.consume(actor.actorId);
        const gateway = gatewayOrFail();
        const photo = await readProfilePhoto(context.formData?.get('file'));
        await translate(() => gateway.updatePhoto(photo));
        await audit(actor, AUDIT_ACTION.WHATSAPP_PROFILE_CHANGED, { fields: ['photo'] });
        return { data: await translate(() => gateway.profile()) };
      } }),
    defineRoute({ method: 'POST', path: `${PATH}/display-name`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Pedir à Meta a troca do nome exibido (passa por análise)', bodySchema: displayNameSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        writeLimiter.consume(actor.actorId);
        const gateway = gatewayOrFail();
        await translate(() => gateway.requestDisplayName(context.body.name));
        await audit(actor, AUDIT_ACTION.WHATSAPP_DISPLAY_NAME_REQUESTED, {});
        return { data: await translate(() => gateway.displayName()) };
      } }),
  ];
}
