// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { TRUSTED_PROXY_HEADER } from '@adatechnology/module-http';
import { DEFAULT_SITE_BASE_PATH, isValidSiteBasePath } from '@/modules/site/sitePath';
import { EXCHANGE_RATES_PROVIDER_NAMES } from '@/modules/exchangeRates/exchangeRatesProviderNames';
import { TRANSLATION_PROVIDER_NAMES } from '@/modules/translations/translationProvider';

const WHATSAPP_MODE = { META: 'meta', SIMULATOR: 'simulator' } as const;
const EMAIL_MODE = { TEST: 'test', LIVE: 'live' } as const;
const EMAIL_PROVIDER = { RESEND: 'resend', SMTP: 'smtp' } as const;

const BUCKET_KEYS = ['BUCKET_NAME', 'BUCKET_ENDPOINT', 'BUCKET_REGION', 'BUCKET_ACCESS_KEY_ID', 'BUCKET_SECRET_ACCESS_KEY'] as const;

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
    PORT: z.coerce.number().int().positive().default(4100),
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(32),
    GUEST_IDENTITY_PEPPER: z.string().min(32).optional(),
    SECRET_ENVELOPE_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes in base64').optional(),
    SECRET_ENVELOPE_KEY_ID: z.string().regex(/^[A-Za-z0-9._-]{1,32}$/).default('v1'),
    PUBLIC_BASE_URL: z.string().url(),
    PANEL_ORIGIN: z.string().url(),
    SITE_ORIGIN: z.string().url(),
    EXTRA_ALLOWED_ORIGINS: z.string().default(''),
    WHATSAPP_MODE: z.enum([WHATSAPP_MODE.META, WHATSAPP_MODE.SIMULATOR]),
    META_APP_SECRET: z.string().min(1).optional(),
    META_VERIFY_TOKEN: z.string().min(1).optional(),
    META_ACCESS_TOKEN: z.string().min(1).optional(),
    META_PHONE_NUMBER_ID: z.string().min(1).optional(),
    META_API_VERSION: z.string().default('v21.0'),
  // Post-sale lines on the company's own Evolution API server (T5.1); without both, the panel says the server is not set.
  EVOLUTION_BASE_URL: z.string().url().optional(),
  EVOLUTION_GLOBAL_API_KEY: z.string().min(16).optional(),
    OPERATIONS_FINANCE_WHATSAPP: z.string().regex(/^\+[1-9]\d{9,14}$/).optional(),
    OPERATIONS_STOCK_WHATSAPP: z.string().regex(/^\+[1-9]\d{9,14}$/).optional(),
    // WhatsApp Business Account: with it the panel offers only the templates Meta approved; without it, every template of the catalog.
    META_WABA_ID: z.string().regex(/^\d{5,20}$/).optional(),
    // The Meta app id: needed only to upload the WhatsApp profile photo (resumable upload is on the app).
    META_APP_ID: z.string().regex(/^\d{5,20}$/).optional(),
    // Meta Conversions API (server-side Lead events). No token = the feature is off. Never logged; the pixel id comes from each company's site settings.
    META_CONVERSIONS_API_TOKEN: z.string().min(1).optional(),
    META_CONVERSIONS_TEST_EVENT_CODE: z.string().min(1).optional(),
    // Google Agenda of the staff (spec 010): `none` = off (the panel hides the button), `google` = the real OAuth client below, `fake` = in-memory Google (tests/demo, refused in production).
    GOOGLE_CALENDAR_PROVIDER: z.enum(['none', 'google', 'fake']).default('none'),
    GOOGLE_OAUTH_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),
    // Phone verification by outbound message (off unless set): an approved WhatsApp authentication template, or Twilio SMS. The default method stays the free inbound one.
    PHONE_VERIFICATION_TEMPLATE_NAME: z.string().min(1).optional(),
    PHONE_VERIFICATION_TEMPLATE_LANGUAGE: z.string().min(2).default('pt_BR'),
    SMS_TWILIO_ACCOUNT_SID: z.string().min(1).optional(),
    SMS_TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
    SMS_TWILIO_FROM: z.string().min(1).optional(),
    // Test simulator next to the real channel; on by default outside production, never in production (see isSimulatorAvailable).
    SIMULATOR_ENABLED: z.enum(['true', 'false']).optional(),
    DEFAULT_TENANT_SLUG: z.string().min(1),
    SEED_OWNER_EMAIL: z.string().email().optional(),
    SEED_OWNER_PASSWORD: z.string().min(8).optional(),
    STATIC_ROOT: z.string().optional(),
    // false on the deployed api service: the site and the panel run as their own services (frontendServer.ts) and proxy /v1 here.
    SERVE_FRONTENDS: z.enum(['true', 'false']).default('true'),
    // '::' on Railway so the private network (IPv6) reaches the api service; the default keeps local dev on IPv4.
    HOST: z.string().min(1).default('0.0.0.0'),
    // all (dev, one process) | api (HTTP only) | worker (queues and minute schedules) | cron (daily jobs, run once and exit).
    PROCESS_ROLE: z.enum(['all', 'api', 'worker', 'cron']).default('all'),
    // Error tracking: no SENTRY_DSN = off (dev, test). SENTRY_ENVIRONMENT defaults to the resolved APP_ENV.
    // SENTRY_BROWSER_DSN reaches the site and the panel at runtime through site-config (a DSN is public by design, never compiled in).
    SENTRY_DSN: z.string().url().optional(),
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),
    SENTRY_BROWSER_DSN: z.string().url().optional(),
    // Cloudflare Turnstile on the site's booking form (optional; both or neither). The site key reaches the site through site-config.
    TURNSTILE_SITE_KEY: z.string().min(1).optional(),
    TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
    RAILWAY_GIT_COMMIT_SHA: z.string().min(1).optional(),
    // Private S3-compatible bucket (Railway bucket by reference) for every stored file; all five are required when NODE_ENV=production.
    // Without them dev and test use a local adapter (infra/storage/createObjectStorage.ts).
    BUCKET_NAME: z.string().min(1).optional(),
    BUCKET_ENDPOINT: z.string().url().optional(),
    BUCKET_REGION: z.string().min(1).optional(),
    BUCKET_ACCESS_KEY_ID: z.string().min(1).optional(),
    BUCKET_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    SITE_BASE_PATH: z.string().refine(isValidSiteBasePath, 'must start with /, have no trailing / (except "/") and no ..').default(DEFAULT_SITE_BASE_PATH),
    // test (default) captures every e-mail in the database and sends nothing; live needs the provider settings below.
    EMAIL_MODE: z.enum([EMAIL_MODE.TEST, EMAIL_MODE.LIVE]).default(EMAIL_MODE.TEST),
    EMAIL_PROVIDER: z.enum([EMAIL_PROVIDER.RESEND, EMAIL_PROVIDER.SMTP]).default(EMAIL_PROVIDER.RESEND),
    RESEND_API_KEY: z.string().min(1).optional(),
    SMTP_URL: z.string().url().optional(),
    EMAIL_FROM: z.string().min(3).optional(),
    EMAIL_REPLY_TO: z.string().min(3).optional(),
    // Web push for the staff panel: all three or none (without them the browser toggle is hidden and no push is sent).
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z.string().regex(/^(mailto:|https:\/\/)/, 'must start with mailto: or https://').optional(),
    TRUSTED_PROXY_HEADER: z.enum([TRUSTED_PROXY_HEADER.NONE, TRUSTED_PROXY_HEADER.X_REAL_IP, TRUSTED_PROXY_HEADER.X_FORWARDED_FOR]).default(TRUSTED_PROXY_HEADER.NONE),
    // "Traduzir automaticamente" in the panel: none (default, button hidden) or fake (tests/demos only, never in production).
    TRANSLATION_PROVIDER: z.enum(TRANSLATION_PROVIDER_NAMES).default('none'),
    // Converted prices on the site: bcb (Banco Central PTAX, Frankfurter fallback), fake (tests/demos only, never in production) or none (feature off).
    EXCHANGE_RATES_PROVIDER: z.enum(EXCHANGE_RATES_PROVIDER_NAMES).default('bcb'),
    // Stripe API version sent as `Stripe-Version` (for example 2026-11-18.endive); empty keeps the version pinned by the provider package.
    STRIPE_API_VERSION: z.string().regex(/^\d{4}-\d{2}-\d{2}(\.[a-z]+)?$/).optional(),
  })
  .superRefine((value, context) => {
    if (value.TRANSLATION_PROVIDER === 'fake' && (value.APP_ENV === 'production' || (value.NODE_ENV === 'production' && value.APP_ENV === undefined))) {
      context.addIssue({ code: 'custom', path: ['TRANSLATION_PROVIDER'], message: 'fake is not allowed in production' });
    }
    if (value.GOOGLE_CALENDAR_PROVIDER === 'fake' && (value.APP_ENV === 'production' || (value.NODE_ENV === 'production' && value.APP_ENV === undefined))) {
      context.addIssue({ code: 'custom', path: ['GOOGLE_CALENDAR_PROVIDER'], message: 'fake is not allowed in production' });
    }
    if (value.GOOGLE_CALENDAR_PROVIDER === 'google' && (!value.GOOGLE_OAUTH_CLIENT_ID || !value.GOOGLE_OAUTH_CLIENT_SECRET)) {
      context.addIssue({ code: 'custom', path: ['GOOGLE_OAUTH_CLIENT_ID'], message: 'GOOGLE_CALENDAR_PROVIDER=google needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET' });
    }
    if (value.EXCHANGE_RATES_PROVIDER === 'fake' && (value.APP_ENV === 'production' || (value.NODE_ENV === 'production' && value.APP_ENV === undefined))) {
      context.addIssue({ code: 'custom', path: ['EXCHANGE_RATES_PROVIDER'], message: 'fake is not allowed in production' });
    }
    // Staging shares the production image (NODE_ENV=production); a dev/test APP_ENV there would be a misconfiguration.
    if (value.NODE_ENV === 'production' && value.APP_ENV !== undefined && !PRODUCTION_RUNTIME_APP_ENVIRONMENTS.has(value.APP_ENV)) {
      context.addIssue({ code: 'custom', path: ['APP_ENV'], message: 'must be absent, "staging" or "production" when NODE_ENV=production' });
    }
    if (resolveAppEnvironment(value) === 'production' && value.TRUSTED_PROXY_HEADER === TRUSTED_PROXY_HEADER.NONE) {
      context.addIssue({ code: 'custom', path: ['TRUSTED_PROXY_HEADER'], message: 'required in production: without it every client shares the proxy IP and the rate limits collapse' });
    }
    if (value.NODE_ENV !== 'test' && !value.GUEST_IDENTITY_PEPPER) {
      context.addIssue({ code: 'custom', path: ['GUEST_IDENTITY_PEPPER'], message: 'required outside test (keyed hash of the guest CPF)' });
    }
    if (value.NODE_ENV !== 'test' && !value.SECRET_ENVELOPE_KEY) {
      context.addIssue({ code: 'custom', path: ['SECRET_ENVELOPE_KEY'], message: 'required outside test (seals the A1 certificate and its password)' });
    }
    if (value.NODE_ENV === 'production') {
      for (const key of BUCKET_KEYS) {
        if (!value[key]) context.addIssue({ code: 'custom', path: [key], message: 'required when NODE_ENV=production (files live in the private bucket, never in the database)' });
      }
    }
    if (Boolean(value.TURNSTILE_SITE_KEY) !== Boolean(value.TURNSTILE_SECRET_KEY)) {
      context.addIssue({ code: 'custom', path: ['TURNSTILE_SITE_KEY'], message: 'TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY go together' });
    }
    const vapidKeys = [value.VAPID_PUBLIC_KEY, value.VAPID_PRIVATE_KEY, value.VAPID_SUBJECT];
    if (vapidKeys.some(Boolean) && !vapidKeys.every(Boolean)) {
      context.addIssue({ code: 'custom', path: ['VAPID_PUBLIC_KEY'], message: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT go together' });
    }
    if (value.EMAIL_MODE === EMAIL_MODE.LIVE) {
      if (!value.EMAIL_FROM) context.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'required when EMAIL_MODE=live' });
      if (value.EMAIL_PROVIDER === EMAIL_PROVIDER.RESEND && !value.RESEND_API_KEY) context.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'required when EMAIL_MODE=live and EMAIL_PROVIDER=resend' });
      if (value.EMAIL_PROVIDER === EMAIL_PROVIDER.SMTP && !value.SMTP_URL) context.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'required when EMAIL_MODE=live and EMAIL_PROVIDER=smtp' });
    }
    if (value.WHATSAPP_MODE !== WHATSAPP_MODE.META) {
      if (resolveAppEnvironment(value) === 'production') {
        context.addIssue({ code: 'custom', path: ['WHATSAPP_MODE'], message: 'simulator is not allowed in production' });
      }
      return;
    }
    const requiredMetaKeys = ['META_APP_SECRET', 'META_VERIFY_TOKEN', 'META_ACCESS_TOKEN', 'META_PHONE_NUMBER_ID'] as const;
    for (const key of requiredMetaKeys) {
      if (!value[key]) context.addIssue({ code: 'custom', path: [key], message: 'required when WHATSAPP_MODE=meta' });
    }
  });

const PRODUCTION_RUNTIME_APP_ENVIRONMENTS: ReadonlySet<string> = new Set(['staging', 'production']);

export type Environment = z.infer<typeof environmentSchema>;
export type AppEnvironment = 'development' | 'test' | 'staging' | 'production';

export function resolveAppEnvironment(value: { readonly NODE_ENV: string; readonly APP_ENV?: AppEnvironment | undefined }): AppEnvironment {
  if (value.APP_ENV) return value.APP_ENV;
  return value.NODE_ENV === 'production' ? 'production' : value.NODE_ENV === 'test' ? 'test' : 'development';
}

export function parseEnvironment(source: Record<string, string | undefined>): Environment {
  return environmentSchema.parse(source);
}

export const environment: Environment = parseEnvironment(process.env);

// The staff test simulator exists only outside production: always in simulator mode, and beside the real Meta channel unless SIMULATOR_ENABLED=false.
export function isSimulatorAvailable(value: { readonly NODE_ENV: string; readonly APP_ENV?: AppEnvironment | undefined; readonly WHATSAPP_MODE: string; readonly SIMULATOR_ENABLED?: string | undefined }): boolean {
  if (resolveAppEnvironment(value) === 'production') return false;
  if (value.WHATSAPP_MODE === WHATSAPP_MODE.SIMULATOR) return true;
  return value.SIMULATOR_ENABLED !== 'false';
}
export { EMAIL_MODE, EMAIL_PROVIDER, WHATSAPP_MODE };
