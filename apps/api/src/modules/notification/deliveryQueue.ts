// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createPostgresQueue, type PostgresQueue } from '@adatechnology/notification-module/queue/postgres';

import type { Database } from '@/infra/database/connection';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('notification-queue');

export function createDeliveryQueue(params: { readonly database: Database; readonly pollIntervalMs?: number }): PostgresQueue {
  return createPostgresQueue({
    db: params.database,
    ...(params.pollIntervalMs ? { pollIntervalMs: params.pollIntervalMs } : {}),
    logger: { debug: () => undefined, info: () => undefined, warn: (message) => logger.warn(message), error: (message) => logger.error(message) },
  });
}
