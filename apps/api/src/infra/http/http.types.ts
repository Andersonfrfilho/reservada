// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { z } from 'zod';

import type { Permission, StaffRole } from '@/modules/staff/shared/permissions.constant';

export type RequestFormData = Awaited<ReturnType<Request['formData']>>;

export const ROUTE_AUTH = { PUBLIC: 'public', STAFF: 'staff', GUEST: 'guest' } as const;
export type RouteAuth = (typeof ROUTE_AUTH)[keyof typeof ROUTE_AUTH];

export type StaffPrincipal = {
  readonly staffId: string;
  readonly tenantId: string;
  readonly role: StaffRole;
};

export type GuestPrincipal = {
  readonly guestId: string;
  readonly tenantId: string;
};

export type CookieInstruction = {
  readonly name: string;
  readonly value: string;
  readonly path: string;
  readonly maxAgeSeconds?: number;
  readonly sameSite: 'Strict' | 'Lax';
};

export type HttpResult = {
  readonly status?: number;
  readonly data?: unknown;
  readonly pagination?: unknown;
  readonly cookies?: readonly CookieInstruction[];
  readonly response?: Response;
};

export type RequestContext<TBody = unknown, TQuery = unknown> = {
  readonly request: Request;
  readonly url: URL;
  readonly params: Readonly<Record<string, string>>;
  readonly query: TQuery;
  readonly body: TBody;
  readonly rawBody: string;
  readonly formData: RequestFormData | undefined;
  readonly ip: string;
  readonly staff: StaffPrincipal | undefined;
  readonly guest: GuestPrincipal | undefined;
  readonly cookies: Readonly<Record<string, string>>;
};

export type RouteDefinition<TBody = unknown, TQuery = unknown> = {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly auth: RouteAuth;
  readonly permission?: Permission;
  readonly summary: string;
  readonly tag: string;
  readonly bodySchema?: z.ZodType<TBody>;
  readonly querySchema?: z.ZodType<TQuery>;
  // The `data` of a 200 answer, for the OpenAPI document.
  readonly responseSchema?: z.ZodType;
  readonly multipart?: boolean;
  readonly handler: (context: RequestContext<TBody, TQuery>) => Promise<HttpResult>;
};

export function defineRoute<TBody = undefined, TQuery = undefined>(
  route: RouteDefinition<TBody, TQuery>,
): RouteDefinition {
  return route as unknown as RouteDefinition;
}
