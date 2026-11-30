// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { InboundDispatchJob } from '@adatechnology/meta-whatsapp-module';
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

// The reply is written to the transcript as it goes out; a message the bot or an agent sent since the job first ran is the marker that this turn already answered.
export async function findRepliedSince(params: { readonly database: Database; readonly job: InboundDispatchJob; readonly since: string }): Promise<boolean> {
  if (params.job.kind !== 'message') return false;
  const rows = await params.database.execute(sql`
    SELECT 1 FROM meta_whatsapp.messages
    WHERE company_id = ${params.job.companyId} AND whatsapp_number = ${params.job.message.from}
      AND direction = 'outbound' AND created_at >= ${params.since}::timestamptz
    LIMIT 1`);
  return rows.length > 0;
}
