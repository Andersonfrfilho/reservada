// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, type RouteDefinition } from './http.types';

type OpenApiOperation = Record<string, unknown>;

function toOpenApiPath(path: string): string {
  return path.replace(/:(\w+)/g, '{$1}');
}

function schemaOf(schema: z.ZodType | undefined): unknown {
  if (!schema) return undefined;
  try {
    return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  } catch {
    return { type: 'object' };
  }
}

function operationOf(route: RouteDefinition): OpenApiOperation {
  const parameters = [...route.path.matchAll(/:(\w+)/g)].map((match) => ({ name: match[1], in: 'path', required: true, schema: { type: 'string' } }));
  const body = schemaOf(route.bodySchema);
  const response = schemaOf(route.responseSchema);
  return {
    summary: route.summary,
    tags: [route.tag],
    ...(route.auth === ROUTE_AUTH.STAFF ? { security: [{ bearerAuth: [] }] } : {}),
    ...(route.permission ? { 'x-permission': route.permission } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(body ? { requestBody: { required: true, content: { [route.multipart ? 'multipart/form-data' : 'application/json']: { schema: body } } } } : {}),
    responses: {
      ...(response ? { '200': { description: 'Envelope `{ data }`', content: { 'application/json': { schema: { type: 'object', properties: { data: response }, required: ['data'] } } } } } : {}),
      default: { description: 'Envelope `{ data }` ou `{ error: { code, message } }`' },
    },
  };
}

export function buildOpenApiDocument(routes: readonly RouteDefinition[]): Record<string, unknown> {
  const paths: Record<string, Record<string, OpenApiOperation>> = {};
  for (const route of routes) {
    const path = toOpenApiPath(route.path);
    paths[path] = { ...paths[path], [route.method.toLowerCase()]: operationOf(route) };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Reservada API', version: '1.0.0', description: 'Atendimento e reservas — Pacote A' },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}

export const SCALAR_DOCS_HTML = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reservada API</title></head>
<body><script id="api-reference" data-url="/v1/openapi.json"></script>
<script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.25.0"></script></body></html>`;
