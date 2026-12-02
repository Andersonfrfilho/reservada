// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidCnpj } from '@/shared/text/cnpj';
import { isValidPostalCode } from '@/shared/text/postalCode';

import type { CertificateService } from './certificate.service';
import { DEFAULT_FONT_PAIR_ID, FONT_PAIRS, MAXIMUM_CERTIFICATE_BYTES } from './company.constant';
import type { CompanyService } from './company.service';
import { buildPublicDarkTheme, findFontPair } from './companyTheme';
import { darkThemeSchema, optionalHexColor, themeColorProblems, themePresetsSchema } from './themePresets';

const TAG = 'Empresa';
const BRAZILIAN_STATES = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
// Opening a PKCS#12 is the one place a password can be guessed: keep attempts per user low.
const certificateLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

const text = (maximum: number) => z.string().trim().max(maximum).default('');

export const companyProfileSchema = z.object({
  tradeName: z.string().trim().min(1, 'Informe o nome fantasia').max(160),
  legalName: text(160),
  taxId: z.string().trim().max(18).default('').refine((value) => value === '' || isValidCnpj(value), 'CNPJ inválido'),
  municipalRegistration: text(30),
  stateRegistration: text(30),
  email: z.string().trim().max(160).default('').refine((value) => value === '' || z.email().safeParse(value).success, 'E-mail inválido'),
  phone: z.string().trim().max(20).default('').refine((value) => value === '' || /^\d{10,11}$/.test(value.replace(/\D/g, '')), 'Telefone inválido'),
  address: z.object({
    postalCode: z.string().trim().max(9).default('').refine((value) => value === '' || isValidPostalCode(value), 'CEP inválido'),
    street: text(160), streetNumber: text(20), complement: text(80), district: text(80), city: text(80),
    state: z.string().trim().toUpperCase().default('').refine((value) => value === '' || BRAZILIAN_STATES.includes(value), 'UF inválida'),
  }),
});

export const companyThemeSchema = z.object({
  primaryColor: optionalHexColor,
  accentColor: optionalHexColor,
  backgroundColor: optionalHexColor,
  surfaceColor: optionalHexColor,
  inkColor: optionalHexColor,
  lineColor: optionalHexColor,
  onPrimaryColor: optionalHexColor,
  dark: darkThemeSchema.nullish().transform((dark) => dark ?? undefined),
  isLogoFollowingTheme: z.boolean().default(false).transform((isFollowing) => (isFollowing ? true : undefined)),
  fontPairId: z.string().trim().default(DEFAULT_FONT_PAIR_ID).refine((value) => findFontPair(value) !== undefined, 'Combinação de fontes desconhecida')
    .transform((value) => (value === DEFAULT_FONT_PAIR_ID ? undefined : value)),
}).superRefine((theme, context) => {
  for (const problem of themeColorProblems(theme)) context.addIssue({ code: 'custom', path: [problem.path], message: problem.message });
});

export const reservationRulesSchema = z.object({
  guestRescheduleMinDays: z.number().int('Use um número inteiro').min(0, 'Use 0 ou mais dias').max(60, 'No máximo 60 dias'),
  guestRescheduleMaxChanges: z.number().int('Use um número inteiro').min(0, 'Use 0 ou mais trocas').max(10, 'No máximo 10 trocas'),
});

const REVIEW_URL_MAXIMUM_LENGTH = 500;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export const reviewLinkSchema = z.object({
  reviewUrl: z.string().trim().max(REVIEW_URL_MAXIMUM_LENGTH, 'Endereço muito longo').default('').refine((value) => value === '' || isHttpsUrl(value), 'Use um endereço que comece com https://'),
});

export const themeTesterSchema = z.object({ isEnabled: z.boolean() });

export type CompanyRoutesDependencies = { readonly companyService: CompanyService; readonly certificateService: CertificateService };

// Every route here needs company:manage, which only the owner holds, so the check is the route's, not the screen's.
export function buildCompanyRoutes({ companyService, certificateService }: CompanyRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.COMPANY_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/company', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Identificação, contato, endereço e aparência da empresa',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const theme = await companyService.getTheme(tenantId);
        return { data: {
          profile: await companyService.getProfile(tenantId),
          theme: {
            primaryColor: theme.primaryColor ?? null, accentColor: theme.accentColor ?? null, backgroundColor: theme.backgroundColor ?? null, surfaceColor: theme.surfaceColor ?? null,
            inkColor: theme.inkColor ?? null, lineColor: theme.lineColor ?? null, onPrimaryColor: theme.onPrimaryColor ?? null, fontPairId: theme.fontPairId ?? DEFAULT_FONT_PAIR_ID,
            dark: buildPublicDarkTheme(theme.dark), isLogoFollowingTheme: theme.isLogoFollowingTheme === true,
          },
          themePresets: await companyService.getThemePresets(tenantId),
          isThemeTesterEnabled: await companyService.getIsThemeTesterEnabled(tenantId),
          fontPairs: FONT_PAIRS,
          reservationRules: await companyService.getReservationRules(tenantId),
          reviewUrl: await companyService.getReviewUrl(tenantId),
        } };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar identificação, contato e endereço', bodySchema: companyProfileSchema,
      handler: async (context) => ({ data: await companyService.updateProfile({ ...actorOf(context), input: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/theme', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar cores e fontes (vazio volta ao padrão do produto)', bodySchema: companyThemeSchema,
      handler: async (context) => ({ data: await companyService.updateTheme({ ...actorOf(context), theme: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/theme-presets', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Substituir a lista de paletas para teste (aparecem no site fora de produção)', bodySchema: themePresetsSchema,
      handler: async (context) => ({ data: await companyService.replaceThemePresets({ ...actorOf(context), presets: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/theme-tester', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Ligar ou desligar o botão "Testar cores" do site (desligado quando a empresa já escolheu o tema)', bodySchema: themeTesterSchema,
      handler: async (context) => ({ data: { isThemeTesterEnabled: await companyService.updateIsThemeTesterEnabled({ ...actorOf(context), isEnabled: context.body.isEnabled }) } }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/company/theme-presets/:presetId/apply', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Aplicar uma paleta como tema real do site (mantém as fontes)',
      handler: async (context) => ({ data: await companyService.applyThemePreset({ ...actorOf(context), presetId: context.params['presetId'] ?? '' }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/company/theme-presets/:presetId', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Remover uma paleta para teste',
      handler: async (context) => ({ data: await companyService.removeThemePreset({ ...actorOf(context), presetId: context.params['presetId'] ?? '' }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/reservation-rules', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar o que o hóspede pode fazer sozinho (troca de data)', bodySchema: reservationRulesSchema,
      handler: async (context) => ({ data: await companyService.updateReservationRules({ ...actorOf(context), rules: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/review-link', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar o link de avaliação da estadia (vazio remove)', bodySchema: reviewLinkSchema,
      handler: async (context) => ({ data: { reviewUrl: await companyService.updateReviewUrl({ ...actorOf(context), reviewUrl: context.body.reviewUrl }) } }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/company/certificate', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Situação do certificado digital A1 (nunca devolve arquivo nem senha)',
      handler: async (context) => ({ data: await certificateService.getSummary(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/certificate', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true,
      summary: 'Enviar ou trocar o certificado A1 (.pfx/.p12, campos "file" e "password")',
      handler: async (context) => {
        const actor = actorOf(context);
        certificateLimiter.consume(actor.actorId);
        const file = context.formData?.get('file');
        const password = context.formData?.get('password');
        if (!file || typeof file === 'string') throw new ValidationError('Envie o certificado no campo "file"');
        if (typeof password !== 'string' || password === '') throw new ValidationError('Informe a senha do certificado', [{ path: 'password', message: 'Informe a senha do certificado' }]);
        if (file.size > MAXIMUM_CERTIFICATE_BYTES) throw new ValidationError('O certificado pode ter no máximo 128 KB');
        return { data: await certificateService.replace({ ...actor, bytes: new Uint8Array(await file.arrayBuffer()), password }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/company/certificate', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Remover o certificado digital',
      handler: async (context) => ({ data: await certificateService.remove(actorOf(context)) }),
    }),
  ];
}
