// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Sql } from 'postgres';

import { STAFF_AUDIENCE, STAGING_SECRET_TABLES } from './stagingRefresh.constant';

type JsonRow = Record<string, unknown>;

// What staging keeps across a refresh: its own logins and its own integration credentials (sandbox keys), never production's.
export type StagingKeepers = {
  readonly stagingTenantId: string | undefined;
  readonly staffUsers: readonly JsonRow[];
  readonly secretRows: Readonly<Record<string, readonly JsonRow[]>>;
};

export type KeepersReport = { readonly staffPasswordsKept: number; readonly staffAccountsAdded: number; readonly secretRowsKept: number };

// A staging still on an older schema simply has nothing of that table to keep.
async function readRows(params: { readonly sql: Sql; readonly table: string; readonly where?: string }): Promise<readonly JsonRow[]> {
  const [exists] = await params.sql<{ found: boolean }[]>`select to_regclass(${params.table}) is not null as found`;
  if (!exists?.found) return [];
  const [result] = await params.sql.unsafe<{ rows: JsonRow[] }[]>(
    `select coalesce(jsonb_agg(to_jsonb(source_row)), '[]'::jsonb) as rows from ${params.table} source_row ${params.where ?? ''}`,
  );
  return result?.rows ?? [];
}

async function tenantIdOf(params: { readonly sql: Sql; readonly slug: string }): Promise<string | undefined> {
  const [tenant] = await params.sql<{ id: string }[]>`select id from public.tenants where slug = ${params.slug}`;
  return tenant?.id;
}

export async function readStagingKeepers(params: { readonly staging: Sql; readonly tenantSlug: string }): Promise<StagingKeepers> {
  const [stagingTenantId, staffUsers, ...secretLists] = await Promise.all([
    tenantIdOf({ sql: params.staging, slug: params.tenantSlug }),
    readRows({ sql: params.staging, table: '"user".users', where: `where audience = '${STAFF_AUDIENCE}' and deleted_at is null` }),
    ...STAGING_SECRET_TABLES.map((table) => readRows({ sql: params.staging, table })),
  ]);
  const secretRows = Object.fromEntries(STAGING_SECRET_TABLES.map((table, index) => [table, secretLists[index] ?? []]));
  return { stagingTenantId, staffUsers, secretRows };
}

function remapTenant(params: { readonly row: JsonRow; readonly column: string; readonly from: string | undefined; readonly to: string }): JsonRow {
  if (params.row[params.column] !== params.from) return params.row;
  return { ...params.row, [params.column]: params.to };
}

async function insertRows(params: { readonly sql: Sql; readonly table: string; readonly rows: readonly JsonRow[] }): Promise<number> {
  if (params.rows.length === 0) return 0;
  const inserted = await params.sql.unsafe(
    `insert into ${params.table} select * from jsonb_populate_recordset(null::${params.table}, ($1::text)::jsonb) on conflict do nothing returning 1`,
    [JSON.stringify(params.rows)],
  );
  return inserted.length;
}

// Team members that exist in both get staging's password; staging-only accounts come along; production-only ones log in
// through "Esqueci minha senha" (the e-mail lands in staging's Mailpit).
async function applyStaff(params: { readonly source: Sql; readonly keepers: StagingKeepers; readonly tenantId: string }): Promise<Omit<KeepersReport, 'secretRowsKept'>> {
  const sourceStaff = await params.source<{ id: string; email: string }[]>`
    select id, lower(email) as email from "user".users where audience = ${STAFF_AUDIENCE} and deleted_at is null`;
  const sourceByEmail = new Map(sourceStaff.map((user) => [user.email, user.id]));
  let staffPasswordsKept = 0;
  const additions: JsonRow[] = [];
  for (const user of params.keepers.staffUsers) {
    const email = String(user.email ?? '').toLowerCase();
    const sourceId = sourceByEmail.get(email);
    if (sourceId === undefined) {
      additions.push(remapTenant({ row: user, column: 'company_id', from: params.keepers.stagingTenantId, to: params.tenantId }));
      continue;
    }
    const passwordHash = typeof user.password_hash === 'string' ? user.password_hash : null;
    await params.source`update "user".users set password_hash = ${passwordHash} where id = ${sourceId}`;
    staffPasswordsKept += 1;
  }
  const staffAccountsAdded = await insertRows({ sql: params.source, table: '"user".users', rows: additions });
  return { staffPasswordsKept, staffAccountsAdded };
}

export async function applyStagingKeepers(params: { readonly source: Sql; readonly keepers: StagingKeepers; readonly tenantSlug: string }): Promise<KeepersReport> {
  const tenantId = await tenantIdOf({ sql: params.source, slug: params.tenantSlug });
  if (tenantId === undefined) throw new Error('the production copy has no company with the deploy slug');
  const staff = await applyStaff({ source: params.source, keepers: params.keepers, tenantId });
  let secretRowsKept = 0;
  for (const table of STAGING_SECRET_TABLES) {
    const rows = (params.keepers.secretRows[table] ?? [])
      .map((row) => remapTenant({ row, column: 'tenant_id', from: params.keepers.stagingTenantId, to: tenantId }));
    secretRowsKept += await insertRows({ sql: params.source, table, rows });
  }
  return { ...staff, secretRowsKept };
}
