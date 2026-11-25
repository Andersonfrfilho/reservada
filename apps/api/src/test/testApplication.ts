// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import { createApplication, type Application } from '@/app';
import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { runMigrations } from '@/infra/database/migrate';
import { seedSitioDaVeinha } from '@/infra/database/seed';
import type { OutgoingMessage } from '@/modules/bot/engine/engine.types';
import type { MessageSender } from '@/modules/conversations/messageSender';

export type SentMessage = { readonly to: string; readonly message: OutgoingMessage };

export type RequestParams = {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  readonly token?: string;
  readonly headers?: Record<string, string>;
  readonly rawBody?: string;
  readonly ip?: string;
};

export type TestResponse = { status: number; body: Record<string, unknown>; headers: Headers };

export type TestContext = {
  readonly application: Application;
  readonly sent: SentMessage[];
  readonly failures: { remaining: number };
  readonly request: (params: RequestParams) => Promise<TestResponse>;
  readonly loginAsOwner: () => Promise<string>;
};

const BASE_URL = 'http://localhost';

export async function resetDatabase(): Promise<void> {
  if (!environment.DATABASE_URL.includes('_test')) throw new Error('refusing to reset a non-test database');
  await database.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
  await database.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await database.execute(sql`CREATE SCHEMA public`);
  await runMigrations();
  await seedSitioDaVeinha({ database, environment });
}

export async function createTestContext(): Promise<TestContext> {
  await resetDatabase();
  const sent: SentMessage[] = [];
  const failures = { remaining: 0 };
  const sender: MessageSender = {
    isSimulator: false,
    send: async (params) => {
      if (failures.remaining > 0) {
        failures.remaining -= 1;
        throw new Error('meta unavailable');
      }
      sent.push(params);
      return { waMessageId: `wamid.test-${sent.length}` };
    },
  };
  const application = createApplication({ environment, database, sender });

  async function request(params: RequestParams): Promise<TestResponse> {
    const headers = new Headers(params.headers);
    if (params.token) headers.set('authorization', `Bearer ${params.token}`);
    const hasJson = params.body !== undefined;
    if (hasJson) headers.set('content-type', 'application/json');
    const response = await application.router.handle(new Request(`${BASE_URL}${params.path}`, {
      method: params.method, headers, body: params.rawBody ?? (hasJson ? JSON.stringify(params.body) : undefined),
    }), params.ip ?? '127.0.0.1');
    if (!response) throw new Error(`no route for ${params.path}`);
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {}, headers: response.headers };
  }

  async function loginAsOwner(): Promise<string> {
    const response = await request({
      method: 'POST', path: '/v1/auth/login',
      body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD }, ip: `owner-${Math.random()}`,
    });
    return (response.body['data'] as { accessToken: string }).accessToken;
  }

  return { application, sent, failures, request, loginAsOwner };
}

export function dataOf<TValue>(body: Record<string, unknown>): TValue {
  return body['data'] as TValue;
}
