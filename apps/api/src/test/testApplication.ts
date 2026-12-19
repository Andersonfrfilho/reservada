// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ServiceInvoiceIssuerPort } from '@/modules/invoices/serviceInvoiceIssuer.port';
import type { FetchLike } from '@adatechnology/stripe-payment-provider';
import type { EmailDriverPort, PushDriverPort } from '@adatechnology/notification-contracts';
import { sql } from 'drizzle-orm';

import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import type { ChannelContentSender, ChannelProviderFactory, ChannelRoomCreator } from '@/modules/channels/channelProviderFactory';
import { createApplication, type Application } from '@/app';
import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { runMigrations } from '@/infra/database/migrate';
import { seedExampleTenant } from '@/infra/database/seed';
import type { GoogleCalendarPort } from '@/modules/googleCalendar/googleCalendar.port';
import type { MetaConversionsClient } from '@/modules/marketing/metaConversions';
import type { PostalCodeFetch } from '@/modules/guests/postalCodeLookup.service';
import type { CnpjFetch } from '@/modules/reservations/cnpjLookup.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';

// One message the fake Graph API accepted: `kind` is text, list or buttons; `body` is the text the contact reads.
// Bun's default hook timeout is 5 s and ignores bunfig; a loaded machine makes migrate + seed pass it.
export const HOOK_TIMEOUT_MILLISECONDS = Number(process.env['TEST_HOOK_TIMEOUT_MS'] ?? 60_000);

export type SentOption = { readonly id: string; readonly title: string; readonly description?: string };
export type SentMessage = {
  readonly to: string;
  readonly kind: string;
  readonly body: string;
  readonly options: readonly SentOption[];
  // Label of the button that opens a list.
  readonly buttonLabel?: string;
  // `cta_url`: the button that opens a link.
  readonly link?: { readonly displayText: string; readonly url: string };
  // Native location message.
  readonly location?: { readonly latitude: number; readonly longitude: number; readonly name?: string; readonly address?: string };
};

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
  // Every request the fake Graph received (path), including media uploads: a contact that must not reach Meta leaves it empty.
  readonly graphRequests: string[];
  // `remaining`: Graph answers 503 (a Meta refusal, never retried); `connectionDrops`: the request never reaches the Graph (a network failure, retried).
  readonly failures: { remaining: number; connectionDrops: number };
  readonly request: (params: RequestParams) => Promise<TestResponse>;
  readonly loginAsOwner: () => Promise<string>;
  readonly stop: () => Promise<void>;
};

const BASE_URL = 'http://localhost';

// A second, empty company in the same database, to prove one tenant never sees another's data.
export function buildExtraTenantParams(slug: string): Parameters<TenantsService['create']>[0] {
  return {
    slug, name: 'Outro Estabelecimento', timezone: 'America/Sao_Paulo', businessHours: [],
    siteSettings: {
      socialLinks: {}, metaPixelId: '', googleTagId: '',
      announcement: { isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '', startsOn: '', endsOn: '' },
    },
  };
}

// The example pack brings brand and photos; tests of the upload routes start from a company with none.
export async function clearCompanyMedia(params: { readonly context: TestContext; readonly token: string }): Promise<void> {
  const { context, token } = params;
  const photos = dataOf<Record<'hero' | 'gallery', { id: string }[]>>((await context.request({ method: 'GET', path: '/v1/settings/photos', token })).body);
  await Promise.all((['hero', 'gallery'] as const).flatMap((kind) => photos[kind].map((photo) => context.request({ method: 'DELETE', path: `/v1/settings/photos/${kind}/${photo.id}`, token }))));
  await Promise.all(['logo', 'mark', 'light', 'favicon', 'assistantAvatar', 'assistantFigure'].map((slot) => context.request({ method: 'DELETE', path: `/v1/settings/brand/${slot}`, token })));
}

const TEST_SCHEMAS = ['public', 'meta_whatsapp', '"user"', 'catalog', 'notification', 'content', 'customer', 'coupons', 'recipes', 'expense', 'link_hub', 'exchange_rates', 'job_queue', 'payment', 'drizzle'] as const;
const DEADLOCK_CODE = '40P01';
const DROP_ATTEMPTS = 5;

function isDeadlock(error: unknown): boolean {
  const cause = error instanceof Error ? (error.cause ?? error) : error;
  return typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === DEADLOCK_CODE;
}

// Work left running by the previous suite can still hold locks; Postgres then picks the drop as the deadlock victim.
async function dropTestSchemas(attempt = 1): Promise<void> {
  try {
    // sql.raw over the fixed schema list above, never user input.
    await database.execute(sql.raw(`DROP SCHEMA IF EXISTS ${TEST_SCHEMAS.join(', ')} CASCADE`));
  } catch (error) {
    if (!isDeadlock(error) || attempt >= DROP_ATTEMPTS) throw error;
    await Bun.sleep(200 * attempt);
    await dropTestSchemas(attempt + 1);
  }
}

export async function resetDatabase(options: { readonly keepPackTableSlots?: boolean } = {}): Promise<void> {
  if (!environment.DATABASE_URL.includes('_test')) throw new Error('refusing to reset a non-test database');
  await dropTestSchemas();
  await database.execute(sql`CREATE SCHEMA public`);
  await runMigrations();
  await seedExampleTenant({ database, environment });
  // The pack's demo periods would narrow every table time the suites book; the suite that needs them sets its own.
  if (options.keepPackTableSlots === true) return;
  await database.execute(sql`UPDATE tenants SET site_settings = site_settings - 'tableBooking'`);
}

type GraphMessage = {
  readonly to: string;
  readonly type: string;
  readonly text?: { body: string };
  readonly image?: { caption?: string };
  readonly location?: { latitude: number; longitude: number; name?: string; address?: string };
  readonly interactive?: {
    type: string;
    body?: { text: string };
    action?: { name?: string; parameters?: { display_text: string; url: string }; button?: string; buttons?: { reply: { id: string; title: string } }[]; sections?: { rows: SentOption[] }[] };
  };
};

function toSentMessage(message: GraphMessage): SentMessage {
  if (message.type !== 'interactive') return { to: message.to, kind: message.type, body: message.text?.body ?? message.image?.caption ?? '', options: [], ...(message.location ? { location: message.location } : {}) };
  const kind = message.interactive?.type === 'button' ? 'buttons' : message.interactive?.type ?? 'interactive';
  const action = message.interactive?.action;
  if (message.interactive?.type === 'cta_url' && action?.parameters) {
    return { to: message.to, kind: 'cta_url', body: message.interactive.body?.text ?? '', options: [], link: { displayText: action.parameters.display_text, url: action.parameters.url } };
  }
  const options = [...(action?.buttons ?? []).map((button) => button.reply), ...(action?.sections ?? []).flatMap((section) => section.rows)];
  return { to: message.to, kind, body: message.interactive?.body?.text ?? '', options, ...(action?.button ? { buttonLabel: action.button } : {}) };
}

// Stands in for the Graph API (config.baseUrl): records every send and fails on demand.
function startFakeGraph(params: { readonly sent: SentMessage[]; readonly graphRequests: string[]; readonly failures: { remaining: number; connectionDrops: number } }) {
  return Bun.serve({
    port: 0,
    fetch: async (request) => {
      params.graphRequests.push(new URL(request.url).pathname);
      if (params.failures.remaining > 0) {
        params.failures.remaining -= 1;
        return Response.json({ error: { message: 'unavailable', code: 2 } }, { status: 503 });
      }
      if (new URL(request.url).pathname.endsWith('/media')) return Response.json({ id: `media.test-${params.sent.length}` });
      params.sent.push(toSentMessage((await request.json()) as GraphMessage));
      return Response.json({ messaging_product: 'whatsapp', messages: [{ id: `wamid.test-${params.sent.length}` }] });
    },
  });
}

export async function createTestContext(options: { readonly now?: () => Date; readonly environmentOverride?: Partial<typeof environment>; readonly cnpjFetch?: CnpjFetch; readonly postalCodeFetch?: PostalCodeFetch; readonly pushDriver?: PushDriverPort; readonly emailProvider?: EmailDriverPort; readonly metaConversionsClient?: MetaConversionsClient; readonly paymentProviderFetch?: FetchLike; readonly channelProviderFactory?: ChannelProviderFactory; readonly channelRoomCreator?: ChannelRoomCreator; readonly channelContentSender?: ChannelContentSender; readonly evolutionFetch?: typeof fetch; readonly metaProfileFetch?: typeof fetch; readonly invoiceIssuer?: ServiceInvoiceIssuerPort; readonly renderInvoicePdf?: (params: { readonly xml: string; readonly isCancelled: boolean }) => Promise<Uint8Array>; readonly keepPackTableSlots?: boolean; readonly googleCalendarPort?: GoogleCalendarPort } = {}): Promise<TestContext> {
  const appEnvironment = { ...environment, ...options.environmentOverride };
  await resetDatabase({ keepPackTableSlots: options.keepPackTableSlots === true });
  const sent: SentMessage[] = [];
  const failures = { remaining: 0, connectionDrops: 0 };
  const graphRequests: string[] = [];
  const graph = startFakeGraph({ sent, graphRequests, failures });
  const graphBaseUrl = `http://localhost:${graph.port}`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(graphBaseUrl) && failures.connectionDrops > 0) {
      failures.connectionDrops -= 1;
      return Promise.reject(new TypeError('fetch failed'));
    }
    return realFetch(input, init);
  }, realFetch) as typeof fetch;
  const application = createApplication({
    environment: appEnvironment, database, userModule: await createStaffUserModule({ database, environment: appEnvironment }), graphBaseUrl, ...(options.now ? { now: options.now } : {}),
    // Never reach BrasilAPI from a test: without a stub every lookup is "unavailable".
    ...(options.postalCodeFetch ? { postalCodeFetch: options.postalCodeFetch } : {}),
    cnpjFetch: options.cnpjFetch ?? (async () => { throw new TypeError('no network in tests'); }),
    ...(options.pushDriver ? { pushDriver: options.pushDriver } : {}),
    ...(options.evolutionFetch ? { evolutionFetch: options.evolutionFetch } : {}),
    ...(options.metaProfileFetch ? { metaProfileFetch: options.metaProfileFetch } : {}),
    // Post-sale lines pause 30 s between messages in real life; tests do not wait.
    postSaleSendGapMs: 0,
    ...(options.emailProvider ? { emailProvider: options.emailProvider } : {}),
    ...(options.metaConversionsClient ? { metaConversionsClient: options.metaConversionsClient } : {}),
    ...(options.googleCalendarPort ? { googleCalendarPort: options.googleCalendarPort } : {}),
    // Never reach Stripe from a test: without a stub every call fails like a network error.
    paymentProviderFetch: options.paymentProviderFetch ?? (async () => { throw new TypeError('no network in tests'); }),
    // Never reach Beds24 from a test: without a fake port every call fails like a network error.
    channelProviderFetch: async () => { throw new TypeError('no network in tests'); },
    ...(options.channelProviderFactory ? { channelProviderFactory: options.channelProviderFactory } : {}),
    ...(options.channelRoomCreator ? { channelRoomCreator: options.channelRoomCreator } : {}),
    // Never reach the Sistema Nacional from a test: without a fake issuer every call fails like a network error.
    invoiceIssuer: options.invoiceIssuer ?? { issue: async () => ({ kind: 'ambiguous', code: 'NETWORK_FAILURE', message: 'no network in tests' }), consult: async () => ({ kind: 'unavailable' }), findAccessKeyByDps: async () => undefined, cancel: async () => ({ kind: 'unavailable' }), testConnection: async () => ({ ok: false, message: 'no network in tests' }) },
    ...(options.renderInvoicePdf ? { renderInvoicePdf: options.renderInvoicePdf } : {}),
    ...(options.channelContentSender ? { channelContentSender: options.channelContentSender } : {}),
  });
  await application.initialize();
  application.notificationRuntime.start();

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

  return { application, sent, graphRequests, failures, request, loginAsOwner, stop: async () => { globalThis.fetch = realFetch; await application.notificationRuntime.stop(); await graph.stop(true); } };
}

export function dataOf<TValue>(body: Record<string, unknown>): TValue {
  return body['data'] as TValue;
}

export const GUEST_TEST_PASSWORD = 'Senha-forte-2031';

// Body of the guest sign-up with every field the site asks for; the e-mail follows the phone so each guest is unique.
export function guestSignUpBody(params: { readonly phone: string; readonly cpf: string; readonly name?: string; readonly email?: string; readonly password?: string }) {
  return {
    name: params.name ?? 'Hóspede Teste', phone: params.phone, cpf: params.cpf,
    email: params.email ?? `hospede${params.phone.replace(/\D/g, '')}@exemplo.test`, password: params.password ?? GUEST_TEST_PASSWORD,
  };
}

// Signs a guest up and returns the session cookie pair ("reservada_guest=...").
export async function signUpGuest(params: { readonly context: TestContext; readonly slug: string; readonly phone: string; readonly cpf: string; readonly ip: string; readonly name?: string }): Promise<string> {
  const response = await params.context.request({
    method: 'POST', path: `/v1/public/${params.slug}/guests`, ip: params.ip, body: guestSignUpBody(params),
  });
  if (response.status !== 201) throw new Error(`guest sign-up failed with ${response.status}`);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

// A guest born from a booking has no password: the CPF is asked once and the password is created, which also opens the session.
export async function openGuestSession(params: { readonly context: TestContext; readonly slug: string; readonly phone: string; readonly cpf: string; readonly ip: string }): Promise<string> {
  const response = await params.context.request({
    method: 'POST', path: `/v1/public/${params.slug}/guests/password-setup`, ip: params.ip,
    body: { phone: params.phone, cpf: params.cpf, password: GUEST_TEST_PASSWORD, email: `hospede${params.phone.replace(/\D/g, '')}@exemplo.test` },
  });
  if (response.status !== 200) throw new Error(`guest password setup failed with ${response.status}`);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}
