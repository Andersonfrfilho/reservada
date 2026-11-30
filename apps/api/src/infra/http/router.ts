// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { hasPermission } from '@/modules/staff/shared/permissions.constant';
import { AppError, ForbiddenError, NotFoundError, RateLimitedError, UnauthenticatedError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { reportUnexpectedError } from '@/shared/observability/errorTracking';

import { parseCookies, serializeCookie } from './cookies';
import { ROUTE_AUTH, type RequestFormData, type GuestPrincipal, type HttpResult, type RequestContext, type RouteDefinition, type StaffPrincipal } from './http.types';
import { createRateLimiter } from './rateLimiter';
import { SECURITY_HEADERS } from './securityHeaders.constant';

const logger = createLogger('http.router');
const MAX_JSON_BODY_BYTES = 1_000_000;
// Flood ceilings per IP, above any honest use (a page of the site loads a few dozen public files); the tight limits live on each route.
const PUBLIC_PATH_PREFIX = '/v1/public/';
const AUTH_PATH_PREFIX = '/v1/auth/';
export const PUBLIC_CEILING = { limit: 600, windowMs: 60_000 } as const;
export const AUTH_CEILING = { limit: 120, windowMs: 60_000 } as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CompiledRoute = {
  readonly route: RouteDefinition;
  readonly segments: readonly string[];
};

export type RouterDependencies = {
  readonly routes: readonly RouteDefinition[];
  readonly allowedOrigins: ReadonlySet<string>;
  readonly authenticateStaff: (authorizationHeader: string | null) => Promise<StaffPrincipal | undefined>;
  readonly authenticateGuest: (cookies: Readonly<Record<string, string>>) => Promise<GuestPrincipal | undefined>;
  readonly isSecureCookie: boolean;
  // Routes of an SDK module (module-http fetch router), tried when no Reservada route matches.
  readonly fallback?: { readonly match: (request: Request) => boolean; readonly handle: (request: Request, options: { readonly ip: string }) => Promise<Response> };
};

export type Router = {
  readonly handle: (request: Request, ip: string) => Promise<Response | undefined>;
  readonly routes: readonly RouteDefinition[];
};

export function createRouter(dependencies: RouterDependencies): Router {
  const publicCeiling = createRateLimiter(PUBLIC_CEILING);
  const authCeiling = createRateLimiter(AUTH_CEILING);
  const compiled: CompiledRoute[] = dependencies.routes.map((route) => ({ route, segments: splitPath(route.path) }));

  async function handle(request: Request, ip: string): Promise<Response | undefined> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/v1/')) return undefined;
    const origin = request.headers.get('origin');
    const corsHeaders = buildCorsHeaders({ origin, allowedOrigins: dependencies.allowedOrigins });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    try {
      if (url.pathname.startsWith(PUBLIC_PATH_PREFIX)) publicCeiling.consume(ip);
      if (url.pathname.startsWith(AUTH_PATH_PREFIX)) authCeiling.consume(ip);
      const match = matchRoute({ compiled, method: request.method, pathname: url.pathname });
      if (!match && dependencies.fallback?.match(request)) return withHeaders({ response: await dependencies.fallback.handle(request, { ip }), headers: corsHeaders });
      if (!match) return jsonResponse({ status: 404, payload: errorPayload(ERROR_CODES.NOT_FOUND, 'Rota não encontrada'), headers: corsHeaders });
      const context = await buildContext({ request, url, ip, route: match.route, params: match.params, dependencies });
      const result = await match.route.handler(context);
      return buildResponse({ result, headers: corsHeaders, isSecureCookie: dependencies.isSecureCookie });
    } catch (error) {
      return errorResponse({ error, headers: corsHeaders, request });
    }
  }

  return { handle, routes: dependencies.routes };
}

function withHeaders(params: { readonly response: Response; readonly headers: Headers }): Response {
  params.headers.forEach((value, name) => params.response.headers.set(name, value));
  return params.response;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function matchRoute(params: {
  readonly compiled: readonly CompiledRoute[];
  readonly method: string;
  readonly pathname: string;
}): { route: RouteDefinition; params: Record<string, string> } | undefined {
  const requestSegments = splitPath(params.pathname);
  for (const candidate of params.compiled) {
    if (candidate.route.method !== params.method) continue;
    const routeParams = matchSegments({ routeSegments: candidate.segments, requestSegments });
    if (routeParams) return { route: candidate.route, params: routeParams };
  }
  return undefined;
}

function matchSegments(params: {
  readonly routeSegments: readonly string[];
  readonly requestSegments: readonly string[];
}): Record<string, string> | undefined {
  if (params.routeSegments.length !== params.requestSegments.length) return undefined;
  const result: Record<string, string> = {};
  for (const [index, segment] of params.routeSegments.entries()) {
    const value = params.requestSegments[index] ?? '';
    if (segment.startsWith(':')) {
      result[segment.slice(1)] = safeDecode(value);
      continue;
    }
    if (segment !== value) return undefined;
  }
  return result;
}

async function buildContext(params: {
  readonly request: Request;
  readonly url: URL;
  readonly ip: string;
  readonly route: RouteDefinition;
  readonly params: Record<string, string>;
  readonly dependencies: RouterDependencies;
}): Promise<RequestContext> {
  const { request, route, dependencies } = params;
  const identifier = params.params['id'];
  if (identifier !== undefined && !UUID_PATTERN.test(identifier)) throw new NotFoundError('Registro');
  const cookies = parseCookies(request.headers.get('cookie'));
  const staff = route.auth === ROUTE_AUTH.STAFF ? await requireStaff({ request, route, dependencies }) : undefined;
  const guest = route.auth === ROUTE_AUTH.GUEST ? await requireGuest({ cookies, dependencies }) : undefined;
  const { rawBody, formData } = await readBody({ request, isMultipart: route.multipart === true });
  return {
    request,
    url: params.url,
    params: params.params,
    query: parseWithSchema({ schema: route.querySchema, value: Object.fromEntries(params.url.searchParams) }),
    body: route.bodySchema ? parseWithSchema({ schema: route.bodySchema, value: parseJson(rawBody) }) : undefined,
    rawBody,
    formData,
    ip: params.ip,
    staff,
    guest,
    cookies,
  };
}

async function requireStaff(params: {
  readonly request: Request;
  readonly route: RouteDefinition;
  readonly dependencies: RouterDependencies;
}): Promise<StaffPrincipal> {
  const principal = await params.dependencies.authenticateStaff(params.request.headers.get('authorization'));
  if (!principal) throw new UnauthenticatedError();
  if (params.route.permission && !hasPermission({ role: principal.role, permission: params.route.permission })) {
    throw new ForbiddenError();
  }
  return principal;
}

async function requireGuest(params: {
  readonly cookies: Readonly<Record<string, string>>;
  readonly dependencies: RouterDependencies;
}): Promise<GuestPrincipal> {
  const principal = await params.dependencies.authenticateGuest(params.cookies);
  if (!principal) throw new UnauthenticatedError('Entre na sua conta para continuar');
  return principal;
}

async function readBody(params: {
  readonly request: Request;
  readonly isMultipart: boolean;
}): Promise<{ rawBody: string; formData: RequestFormData | undefined }> {
  if (params.request.method === 'GET' || params.request.method === 'DELETE') return { rawBody: '', formData: undefined };
  if (params.isMultipart) return { rawBody: '', formData: await params.request.formData() };
  const rawBody = await params.request.text();
  if (rawBody.length > MAX_JSON_BODY_BYTES) throw new ValidationError('Corpo da requisição grande demais');
  return { rawBody, formData: undefined };
}

function parseJson(rawBody: string): unknown {
  if (rawBody.trim() === '') return {};
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new ValidationError('JSON inválido');
  }
}

function parseWithSchema<TValue>(params: { readonly schema: z.ZodType<TValue> | undefined; readonly value: unknown }): TValue {
  if (!params.schema) return params.value as TValue;
  const parsed = params.schema.safeParse(params.value);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
  throw new ValidationError('Dados inválidos', issues);
}

function buildCorsHeaders(params: { readonly origin: string | null; readonly allowedOrigins: ReadonlySet<string> }): Headers {
  const headers = new Headers(SECURITY_HEADERS);
  if (params.origin && params.allowedOrigins.has(params.origin)) {
    headers.set('access-control-allow-origin', params.origin);
    headers.set('access-control-allow-credentials', 'true');
    headers.set('access-control-allow-headers', 'authorization, content-type');
    headers.set('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set('vary', 'origin');
  }
  return headers;
}

function buildResponse(params: { readonly result: HttpResult; readonly headers: Headers; readonly isSecureCookie: boolean }): Response {
  if (params.result.response) {
    // A route that built its own response may set a header on purpose (the e-mail preview frame allows the panel to embed it): its value stays.
    params.headers.forEach((value, key) => { if (!params.result.response?.headers.has(key)) params.result.response?.headers.set(key, value); });
    return params.result.response;
  }
  for (const cookie of params.result.cookies ?? []) {
    params.headers.append('set-cookie', serializeCookie({ cookie, isSecure: params.isSecureCookie }));
  }
  const status = params.result.status ?? 200;
  if (status === 204) return new Response(null, { status, headers: params.headers });
  const payload = params.result.pagination === undefined
    ? { data: params.result.data ?? null }
    : { data: params.result.data, pagination: params.result.pagination };
  return jsonResponse({ status, payload, headers: params.headers });
}

function jsonResponse(params: { readonly status: number; readonly payload: unknown; readonly headers: Headers }): Response {
  params.headers.set('content-type', 'application/json; charset=utf-8');
  params.headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(params.payload), { status: params.status, headers: params.headers });
}

function errorPayload(code: string, message: string, details?: unknown): { error: Record<string, unknown> } {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

function errorResponse(params: { readonly error: unknown; readonly headers: Headers; readonly request: Request }): Response {
  const { error, headers } = params;
  if (error instanceof RateLimitedError) headers.set('retry-after', String(error.retryAfterSeconds));
  if (error instanceof AppError) {
    if (error.status >= 500) {
      logger.error('request failed', { code: error.code, path: new URL(params.request.url).pathname });
      reportUnexpectedError(error);
    }
    return jsonResponse({ status: error.status, payload: errorPayload(error.code, error.message, error.details), headers });
  }
  logger.error('unexpected error', {
    path: new URL(params.request.url).pathname,
    method: params.request.method,
    error: describeError(error),
    stackFrames: error instanceof Error ? error.stack?.split('\n').filter((line) => line.trim().startsWith('at ')).slice(0, 8).join('\n') : undefined,
  });
  reportUnexpectedError(error);
  return jsonResponse({ status: 500, payload: errorPayload(ERROR_CODES.INTERNAL_ERROR, 'Erro interno. Tente de novo.'), headers });
}
