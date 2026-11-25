// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NonceStoreInterface } from '@adatechnology/meta-whatsapp-module';
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

// Anti-replay of the webhook in Postgres, as in the module's docs/postgres-only.md.
export function createPostgresNonceStore(database: Database): NonceStoreInterface {
  return {
    async setIfAbsent(key, ttlSeconds) {
      const rows = await database.execute(sql`
        INSERT INTO whatsapp_webhook_nonces (key, expires_at)
        VALUES (${key}, now() + make_interval(secs => ${ttlSeconds}))
        ON CONFLICT (key) DO UPDATE SET expires_at = EXCLUDED.expires_at
          WHERE whatsapp_webhook_nonces.expires_at < now()
        RETURNING key`);
      return rows.length === 1;
    },
    async confirm(key, ttlSeconds) {
      await database.execute(sql`
        UPDATE whatsapp_webhook_nonces SET expires_at = now() + make_interval(secs => ${ttlSeconds}) WHERE key = ${key}`);
    },
  };
}

export async function purgeExpiredNonces(database: Database): Promise<void> {
  await database.execute(sql`DELETE FROM whatsapp_webhook_nonces WHERE expires_at < now()`);
}
