// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolve } from 'node:path';

import { environment, resolveAppEnvironment } from '@/config/environment';
import { closeDatabase, database } from '@/infra/database/connection';
import { runMigrations } from '@/infra/database/migrate';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { createLogger } from '@/shared/logging/logger';

import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { createApplication } from './app';

const logger = createLogger('main');
const SHUTDOWN_TIMEOUT_MS = 10_000;
const MAXIMUM_REQUEST_BODY_BYTES = 4 * 1024 * 1024;

function resolveClientIp(params: { readonly request: Request; readonly socketAddress: string | undefined }): string {
  const realIp = params.request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwardedHop = params.request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return forwardedHop || params.socketAddress || 'unknown';
}
const REPOSITORY_ROOT = environment.STATIC_ROOT ?? resolve(import.meta.dir, '../../..');

if (environment.NODE_ENV === 'production') await runMigrations();

const application = createApplication({ environment, database, userModule: await createStaffUserModule({ database, environment }) });
await application.initialize();
const serveStatic = createStaticHandler({ repositoryRoot: REPOSITORY_ROOT, isProduction: resolveAppEnvironment(environment) === 'production' });

const server = Bun.serve({
  port: environment.PORT,
  idleTimeout: 120,
  development: false,
  maxRequestBodySize: MAXIMUM_REQUEST_BODY_BYTES,
  error: () => new Response('Erro interno', { status: 500 }),
  fetch: async (request, bunServer) => {
    const ip = resolveClientIp({ request, socketAddress: bunServer.requestIP(request)?.address });
    const apiResponse = await application.router.handle(request, ip);
    if (apiResponse) return apiResponse;
    const sitemapResponse = await application.handleSitemap(request);
    if (sitemapResponse) return sitemapResponse;
    return (await serveStatic(request)) ?? new Response('Not found', { status: 404 });
  },
});

application.whatsapp.worker.start();
logger.info('server started', { port: server.port, whatsappMode: environment.WHATSAPP_MODE });

let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  application.whatsapp.worker.stop();
  await server.stop();
  await closeDatabase();
  clearTimeout(forceExit);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
