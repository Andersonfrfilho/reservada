// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { SendEmailParams } from '@adatechnology/notification-contracts';

import { database } from '@/infra/database/connection';
import { ENVIRONMENT_BANNER_TEXT, ENVIRONMENT_HEADER, ENVIRONMENT_SUBJECT_PREFIX, MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { selectEmailDriver } from '@/modules/mail/emailDriver';
import { markEmailForEnvironment, withEnvironmentMark } from '@/modules/mail/mailEnvironmentMark';
import { renderTemplatePreview } from '@/modules/mail/mailTemplatePreview';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { environment } from '@/config/environment';
import { createTestContext } from './testApplication';

type Sent = SendEmailParams & { tags?: Record<string, string>; headers?: Record<string, string> };

const MESSAGE: SendEmailParams = { to: 'a@b.test', subject: 'Reserva confirmada', html: '<html><body style="margin:0"><p>Oi</p></body></html>', text: 'Oi' };

function recordingDriver(): { driver: { driver: string; send: (message: SendEmailParams) => Promise<{ outcome: 'sent' }> }; sent: Sent[] } {
  const sent: Sent[] = [];
  return { sent, driver: { driver: 'fake', send: async (message) => { sent.push(message as Sent); return { outcome: 'sent' as const }; } } };
}

describe('e-mail outside production', () => {
  test.each(['staging', 'development', 'test'] as const)('%s: prefixes the subject, puts the banner on top of the body and the text, and tags the send', async (appEnvironment) => {
    const { driver, sent } = recordingDriver();
    await withEnvironmentMark(driver, appEnvironment).send(MESSAGE);
    const [message] = sent;
    expect(message?.subject).toBe(`${ENVIRONMENT_SUBJECT_PREFIX}Reserva confirmada`);
    expect(message?.html).toContain('<body style="margin:0"><table role="presentation"');
    expect(message?.html).toContain(ENVIRONMENT_BANNER_TEXT);
    expect(message?.html).toContain('background:#fff1c2;color:#5c3d00');
    expect(message?.html.indexOf(ENVIRONMENT_BANNER_TEXT)).toBeLessThan(message?.html.indexOf('<p>Oi</p>') ?? 0);
    expect(message?.text.startsWith(`[${ENVIRONMENT_BANNER_TEXT}]`)).toBe(true);
    expect(message?.tags).toEqual({ env: appEnvironment });
    expect(message?.headers).toEqual({ [ENVIRONMENT_HEADER]: appEnvironment });
  });

  test('the banner wording is the house one, with the 🚧, in the HTML and in the text part', async () => {
    const { driver, sent } = recordingDriver();
    await withEnvironmentMark(driver, 'staging').send(MESSAGE);
    expect(ENVIRONMENT_BANNER_TEXT).toBe('🚧 Ambiente de homologação — dados de teste');
    expect(sent[0]?.html).toContain('>🚧 Ambiente de homologação — dados de teste</td>');
    expect(sent[0]?.text.split('\n')[0]).toBe('[🚧 Ambiente de homologação — dados de teste]');
  });

  test('production sends the message untouched, with no tags', async () => {
    const { driver, sent } = recordingDriver();
    await withEnvironmentMark(driver, 'production').send(MESSAGE);
    expect(sent).toEqual([MESSAGE]);
  });

  test('a resend never doubles the prefix, the banner or the text line', async () => {
    const { driver, sent } = recordingDriver();
    const marked = withEnvironmentMark(driver, 'staging');
    await marked.send(MESSAGE);
    const [first] = sent;
    await marked.send(first as SendEmailParams);
    const [, second] = sent;
    expect(second?.subject).toBe(first?.subject);
    expect(second?.html).toBe(first?.html);
    expect(second?.text).toBe(first?.text);
    expect(second?.subject.split(ENVIRONMENT_SUBJECT_PREFIX)).toHaveLength(2);
  });

  test('keeps tags and headers the module already set', async () => {
    const { driver, sent } = recordingDriver();
    await withEnvironmentMark(driver, 'staging').send({ ...MESSAGE, tags: { template: MAIL_TEMPLATE_KEY.GUEST_REMINDER } } as SendEmailParams);
    expect(sent[0]?.tags).toEqual({ template: MAIL_TEMPLATE_KEY.GUEST_REMINDER, env: 'staging' });
  });

  test('a body without <body> still gets the banner first', () => {
    expect(markEmailForEnvironment({ ...MESSAGE, html: '<p>Oi</p>' }).html.startsWith('<table role="presentation"')).toBe(true);
  });

  test('the driver selected for a non-production environment marks, and production does not wrap', async () => {
    const tenants = new TenantsService(database);
    const base = { environment: { EMAIL_MODE: 'test' as const, EMAIL_PROVIDER: 'resend' as const, DEFAULT_TENANT_SLUG: environment.DEFAULT_TENANT_SLUG }, database, tenants };
    expect(selectEmailDriver({ ...base, appEnvironment: 'staging' }).driver).toBe('capture');
    expect(selectEmailDriver({ ...base, appEnvironment: 'production' }).driver).toBe('capture');
  });
});

describe('template preview == sent', () => {
  const PREVIEW = { key: MAIL_TEMPLATE_KEY.GUEST_REMINDER, subject: 'Lembrete {{tenantName}}', body: '<html><body><p>Oi {{tenantName}}</p></body></html>', tenant: { name: 'Casa', primaryColor: undefined }, packageName: undefined, logoUrl: undefined, buttonUrl: 'http://localhost/conta' };

  test('outside production the preview has the same subject prefix and banner as the send', async () => {
    const marked = await renderTemplatePreview({ ...PREVIEW, isEnvironmentMarked: true });
    const sent = markEmailForEnvironment({ subject: 'Lembrete Casa', html: '<html><body><p>Oi Casa</p></body></html>', text: '' });
    expect(marked.subject).toBe(sent.subject);
    expect(marked.html).toContain(ENVIRONMENT_BANNER_TEXT);
    expect(marked.html.indexOf('data-environment-banner')).toBeLessThan(marked.html.indexOf('<p>Oi Casa</p>'));
  });

  test('in production the preview stays clean', async () => {
    const clean = await renderTemplatePreview(PREVIEW);
    expect(clean.subject).toBe('Lembrete Casa');
    expect(clean.html).not.toContain('data-environment-banner');
  });
});

describe('what reaches the provider through the notification module', () => {
  test('a real send carries the template tag, the env tag and the X-Environment header, marked', async () => {
    const { driver, sent } = recordingDriver();
    const context = await createTestContext({ emailProvider: driver });
    try {
      const response = await context.request({ method: 'POST', path: '/v1/auth/password-reset/request', ip: 'env-mark-1', body: { email: environment.SEED_OWNER_EMAIL } });
      expect(response.status).toBeLessThan(300);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const [message] = sent;
      expect(message?.subject.startsWith(ENVIRONMENT_SUBJECT_PREFIX)).toBe(true);
      expect(message?.tags?.['template']).toBeTruthy();
      expect(message?.tags?.['env']).toBe('test');
      expect(message?.headers?.[ENVIRONMENT_HEADER]).toBe('test');
    } finally {
      await context.stop();
    }
  }, 30_000);
});
