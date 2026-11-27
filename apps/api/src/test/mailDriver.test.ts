// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { EMAIL_MODE, EMAIL_PROVIDER, parseEnvironment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createCaptureEmailDriver, selectEmailDriver, withoutInlineLogo } from '@/modules/mail/emailDriver';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { environment } from '@/config/environment';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';
import { listOutbox } from './mailSupport';

const BASE = { ...environment } as unknown as Record<string, string | number | undefined>;
const tenants = new TenantsService(database);

function parse(overrides: Record<string, string | undefined>) {
  const source = { ...Object.fromEntries(Object.entries(BASE).map(([key, value]) => [key, value === undefined ? undefined : String(value)])), ...overrides };
  return parseEnvironment(source);
}

describe('e-mail environment', () => {
  test('defaults to test mode with Resend and nothing else required', () => {
    const parsed = parse({ EMAIL_MODE: undefined, EMAIL_PROVIDER: undefined, EMAIL_FROM: undefined, RESEND_API_KEY: undefined });
    expect(parsed.EMAIL_MODE).toBe(EMAIL_MODE.TEST);
    expect(parsed.EMAIL_PROVIDER).toBe(EMAIL_PROVIDER.RESEND);
  });

  test('live mode without the provider settings refuses to boot', () => {
    expect(() => parse({ EMAIL_MODE: 'live', EMAIL_FROM: undefined, RESEND_API_KEY: undefined })).toThrow();
    expect(() => parse({ EMAIL_MODE: 'live', EMAIL_FROM: 'Casa <casa@exemplo.test>', RESEND_API_KEY: undefined })).toThrow();
    expect(() => parse({ EMAIL_MODE: 'live', EMAIL_PROVIDER: 'smtp', EMAIL_FROM: 'casa@exemplo.test', SMTP_URL: undefined })).toThrow();
    expect(parse({ EMAIL_MODE: 'live', EMAIL_FROM: 'Casa <casa@exemplo.test>', RESEND_API_KEY: 're_teste' }).EMAIL_MODE).toBe('live');
    expect(parse({ EMAIL_MODE: 'live', EMAIL_PROVIDER: 'smtp', EMAIL_FROM: 'casa@exemplo.test', SMTP_URL: 'smtp://localhost:1025' }).EMAIL_PROVIDER).toBe('smtp');
  });
});

describe('driver selection by environment', () => {
  const live = { EMAIL_FROM: 'casa@exemplo.test', RESEND_API_KEY: 're_teste', SMTP_URL: 'smtp://localhost:1025', DEFAULT_TENANT_SLUG: environment.DEFAULT_TENANT_SLUG };

  test('test mode always captures, even with live credentials present', () => {
    const driver = selectEmailDriver({ environment: { ...live, EMAIL_MODE: 'test', EMAIL_PROVIDER: 'resend' }, appEnvironment: 'production', database, tenants });
    expect(driver.driver).toBe('capture');
  });

  test('live mode uses the provider named by EMAIL_PROVIDER', () => {
    expect(selectEmailDriver({ environment: { ...live, EMAIL_MODE: 'live', EMAIL_PROVIDER: 'resend' }, appEnvironment: 'production', database, tenants }).driver).toBe('resend');
    expect(selectEmailDriver({ environment: { ...live, EMAIL_MODE: 'live', EMAIL_PROVIDER: 'smtp' }, appEnvironment: 'production', database, tenants }).driver).toBe('smtp');
  });

  test('the live driver drops the inline logo until the e-mail provider supports it', async () => {
    const sent: unknown[] = [];
    const inner = { driver: 'resend', send: async (message: unknown) => { sent.push(message); return { outcome: 'sent' as const }; } };
    const wrapped = withoutInlineLogo(inner);
    await wrapped.send({ to: 'a@b.test', subject: 's', text: 't', html: '<p>x</p><img src="cid:logo" width="1">', attachments: [{ filename: 'logo.png', contentType: 'image/png', url: 'http://localhost/x' }, { filename: 'reserva.ics', contentType: 'text/calendar', url: 'http://localhost/y' }] });
    expect(JSON.stringify(sent)).not.toContain('cid:logo');
    expect(JSON.stringify(sent)).toContain('reserva.ics');
    expect(JSON.stringify(sent)).not.toContain('logo.png');

  });
});

describe('test-mode capture', () => {
  test('keeps the rendered message in the outbox and reports it as sent', async () => {
    const context = await createTestContext();
    try {
      const driver = createCaptureEmailDriver({ database, tenants, tenantSlug: environment.DEFAULT_TENANT_SLUG });
      const result = await driver.send({ to: 'maria@exemplo.test', subject: 'Olá', html: '<p>oi</p>', text: 'oi', attachments: [{ filename: 'reserva.ics', contentType: 'text/calendar', url: 'http://localhost/a.ics' }] });
      expect(result.outcome).toBe('sent');
      const [row] = await listOutbox();
      expect(row).toMatchObject({ toAddress: 'maria@exemplo.test', subject: 'Olá', html: '<p>oi</p>', textBody: 'oi' });
      expect(JSON.stringify(row?.attachments)).toContain('reserva.ics');
    } finally {
      await context.stop();
    }
  }, HOOK_TIMEOUT_MILLISECONDS);
});
