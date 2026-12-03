// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun --env-file=<env> src/infra/database/listNegativeHolidayPackages.ts   (read-only; run before rolling out the 0% holiday floor)
import { sql } from 'drizzle-orm';

import { closeDatabase, database } from './connection';

const write = (line: string): void => void process.stdout.write(`${line}\n`);

// Packages whose stored holiday rule has a negative percent: they read as 0% now, and the next save of the rule must be 0 or more.
const rows = await database.execute<{ id: string; name: string; percent: string }>(sql`
  SELECT id, name, attributes #>> '{details,pricing,holiday,adjustment,percent}' AS percent
  FROM catalog.products
  WHERE attributes #>> '{details,pricing,holiday,adjustment,kind}' = 'percent'
    AND (attributes #>> '{details,pricing,holiday,adjustment,percent}')::numeric < 0`);
write(`${rows.length} pacote(s) com percentual de feriado negativo`);
for (const row of rows) write(`${row.id}\t${row.name}\t${row.percent}%`);
await closeDatabase();
