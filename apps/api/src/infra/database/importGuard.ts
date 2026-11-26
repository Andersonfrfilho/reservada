// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sql } from 'drizzle-orm';

import type { Database } from './connection';
import { MIGRATIONS_FOLDER } from './migrate';

type JournalFile = { readonly entries: readonly { readonly tag: string }[] };

// host:port/database only: never the user or the password.
export function maskDatabaseTarget(databaseUrl: string): string {
  const { hostname, port, pathname } = new URL(databaseUrl);
  return `${hostname}${port ? `:${port}` : ''}${pathname}`;
}

// Read-only: compares the hash of every app migration file with the migrator's journal; never applies anything.
export async function listPendingMigrations(database: Database): Promise<readonly string[]> {
  const journal = JSON.parse(await readFile(join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8')) as JournalFile;
  const applied = await database.execute<{ hash: string }>(sql`select hash from drizzle.__drizzle_migrations`).then(
    (rows) => new Set(rows.map((row) => row.hash)),
    () => new Set<string>(),
  );
  const pending: string[] = [];
  for (const { tag } of journal.entries) {
    const hash = createHash('sha256').update(await readFile(join(MIGRATIONS_FOLDER, `${tag}.sql`), 'utf8')).digest('hex');
    if (!applied.has(hash)) pending.push(tag);
  }
  return pending;
}
