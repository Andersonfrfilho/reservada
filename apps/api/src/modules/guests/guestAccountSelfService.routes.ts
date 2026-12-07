// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ForbiddenError, ValidationError } from '@/shared/errors/AppError';
import { isValidCpf } from '@/shared/text/cpf';

import { PHONE_VERIFICATION_METHOD } from './guestAccount.constant';
import { GUEST_ACTIVATION_MODE, type GuestActivationService } from './guestActivation.service';
import type { GuestAccountSelfService } from './guestAccountSelfService.service';
import type { GuestPhoneVerificationService } from './guestPhoneVerification.service';
import { PASSWORD_MAX_LENGTH } from './guestPassword';
import { GUEST_SESSION_COOKIE } from './guests.service';

const TAG = 'Público';
const sensitiveLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const staffRecoveryLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const passwordSchema = z.string().min(1, 'Informe a senha').max(PASSWORD_MAX_LENGTH);
const emailSchema = z.string().trim().email('E-mail inválido').max(200);

export type GuestAccountSelfServiceRoutesDependencies = {
  readonly selfService: GuestAccountSelfService;
  readonly phoneVerification: GuestPhoneVerificationService;
  readonly tenantsService: TenantsService;
  readonly activation: GuestActivationService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly tenantId: string; readonly guestId: string }>;
  readonly guestPhonesOfCustomer: (params: { readonly tenantId: string; readonly customerId: string }) => Promise<readonly string[]>;
};

export function buildGuestAccountSelfServiceRoutes(dependencies: GuestAccountSelfServiceRoutesDependencies): RouteDefinition[] {
  const { selfService, phoneVerification, tenantsService, activation, guestOf, guestPhonesOfCustomer } = dependencies;
  const throttle = (context: RequestContext<unknown, unknown>, guestId: string) => sensitiveLimiter.consume(`${context.ip}:${guestId}`);
  const tenantOf = (context: RequestContext<unknown, unknown>) => tenantsService.findBySlug(context.params['slug'] ?? '');
  const base = '/v1/public/:slug/guests/me';
  const staffPath = '/v1/clients/customers/:id/guest-account';

  return [
    // Identity data (name, CPF) is fixed after sign-up: the guest asks the team to correct it. Refused here so no client can bypass the screen.
    defineRoute({
      method: 'PATCH', path: base, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Nome e CPF não são editáveis pelo hóspede (fale com a equipe)',
      handler: async (context) => {
        await guestOf(context);
        throw new ForbiddenError('Seu nome e seu CPF não podem ser alterados por aqui. Fale com a equipe para corrigir.');
      },
    }),
    defineRoute({
      method: 'POST', path: `${base}/password`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Trocar a senha (senha atual; encerra as outras sessões)',
      bodySchema: z.object({ currentPassword: passwordSchema, newPassword: passwordSchema }),
      handler: async (context) => {
        const principal = await guestOf(context);
        throttle(context, principal.guestId);
        await selfService.changePassword({ ...principal, ...context.body, keepSessionToken: context.cookies[GUEST_SESSION_COOKIE], ip: context.ip });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: `${base}/email/change`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedir a troca de e-mail (senha atual; link para o endereço novo)',
      bodySchema: z.object({ currentPassword: passwordSchema, newEmail: emailSchema }),
      handler: async (context) => {
        const principal = await guestOf(context);
        throttle(context, principal.guestId);
        await selfService.requestEmailChange({ ...principal, ...context.body, ip: context.ip });
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/email/change/confirm', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Confirmar a troca de e-mail pelo link (uso único)',
      bodySchema: z.object({ token: z.string().trim().min(20).max(200) }),
      handler: async (context) => {
        sensitiveLimiter.consume(context.ip);
        await selfService.confirmEmailChange({ tenantId: (await tenantOf(context)).id, token: context.body.token, ip: context.ip });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: `${base}/phone`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Trocar o telefone (senha atual e CPF); fica não verificado',
      bodySchema: z.object({ currentPassword: passwordSchema, phone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30), cpf: z.string().trim().max(20).refine(isValidCpf, 'Informe um CPF válido') }),
      handler: async (context) => {
        const principal = await guestOf(context);
        throttle(context, principal.guestId);
        return { data: await selfService.changePhone({ ...principal, ...context.body, ip: context.ip }) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${base}/phone/verification`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Gerar a mensagem de confirmação do telefone (WhatsApp)',
      handler: async (context) => {
        const principal = await guestOf(context);
        throttle(context, principal.guestId);
        const guest = await selfService.phoneOf(principal);
        return { data: await phoneVerification.start({ tenantId: principal.tenantId, guestId: principal.guestId, phone: guest, now: new Date() }) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${base}/phone/verify`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Conferir o código digitado (métodos de envio)',
      bodySchema: z.object({ code: z.string().trim().min(4).max(10) }),
      handler: async (context) => {
        const principal = await guestOf(context);
        throttle(context, principal.guestId);
        await phoneVerification.verifyCode({ ...principal, code: context.body.code, now: new Date() });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: staffPath, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_READ, tag: 'Clientes', summary: 'Conta do site do cliente: situação de e-mail, telefone e bloqueio',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const phones = await guestPhonesOfCustomer({ tenantId, customerId: context.params['id'] ?? '' });
        const view = await selfService.viewForStaff({ tenantId, phones });
        return { data: view ?? null };
      },
    }),
    defineRoute({
      method: 'POST', path: `${staffPath}/recovery`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_WRITE, tag: 'Clientes',
      summary: 'Recuperação assistida: trocar o e-mail da conta (envia link de senha ao novo) e/ou destravar',
      bodySchema: z.object({ email: emailSchema.optional(), unlock: z.literal(true).optional() }).refine((value) => value.email !== undefined || value.unlock === true, 'Informe o e-mail novo ou destravar'),
      handler: async (context) => {
        const actor = actorOf(context);
        staffRecoveryLimiter.consume(`${actor.actorId}`);
        const phones = await guestPhonesOfCustomer({ tenantId: actor.tenantId, customerId: context.params['id'] ?? '' });
        const view = await selfService.viewForStaff({ tenantId: actor.tenantId, phones });
        if (!view) throw new ValidationError('Este cliente não tem conta no site');
        await selfService.recoverAccount({ tenantId: actor.tenantId, guestId: view.guestId, actorId: actor.actorId, ...context.body, ip: actor.ip });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/company/phone-verification', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Métodos de verificação do telefone e o escolhido',
      handler: async (context) => ({ data: await phoneVerification.listMethods(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/company/guest-activation', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Se o hóspede precisa ter e-mail e celular confirmados para alterar dados',
      handler: async (context) => ({ data: { mode: await activation.modeOf(actorOf(context).tenantId) } }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/guest-activation', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Exigir (ou não) e-mail e celular confirmados',
      bodySchema: z.object({ mode: z.enum([GUEST_ACTIVATION_MODE.OPTIONAL, GUEST_ACTIVATION_MODE.REQUIRED]) }),
      handler: async (context) => {
        const actor = actorOf(context);
        await tenantsService.mutateSiteSettings({ ...actor, auditAction: AUDIT_ACTION.COMPANY_GUEST_ACTIVATION_CHANGED, mutate: async (current) => ({ ...current, guestActivation: context.body.mode }) });
        return { data: { mode: context.body.mode } };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/phone-verification', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Escolher o método de verificação do telefone',
      bodySchema: z.object({ method: z.enum([PHONE_VERIFICATION_METHOD.WHATSAPP_INBOUND, PHONE_VERIFICATION_METHOD.WHATSAPP_TEMPLATE, PHONE_VERIFICATION_METHOD.SMS]) }),
      handler: async (context) => {
        const actor = actorOf(context);
        const { options } = await phoneVerification.listMethods(actor.tenantId);
        const option = options.find((candidate) => candidate.id === context.body.method);
        if (!option?.isAvailable) throw new ValidationError(option?.reason ?? 'Método indisponível', { field: 'method' });
        await tenantsService.mutateSiteSettings({ ...actor, auditAction: AUDIT_ACTION.COMPANY_PHONE_VERIFICATION_CHANGED, mutate: async (current) => ({ ...current, phoneVerificationMethod: context.body.method }) });
        return { data: await phoneVerification.listMethods(actor.tenantId) };
      },
    }),
  ];
}
