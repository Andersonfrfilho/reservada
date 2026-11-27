// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { EMAIL_DRIVER, type DeliveryAttemptResult, type EmailDriverPort, type SendEmailParams } from '@adatechnology/notification-contracts';
import { createEmailProvider } from '@adatechnology/email-provider';

import { EMAIL_MODE, EMAIL_PROVIDER, type AppEnvironment, type Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { emailOutbox } from '@/infra/database/schema';
import type { TenantsService } from '@/modules/tenants/tenants.service';

import { withEnvironmentMark } from './mailEnvironmentMark';

export const CAPTURE_DRIVER_NAME = 'capture';
const LOGO_FILENAME_PREFIX = 'logo.';
const LOGO_IMG_PATTERN = /<img[^>]*src="cid:logo"[^>]*>/gi;

type EmailEnvironment = Pick<Environment, 'EMAIL_MODE' | 'EMAIL_PROVIDER' | 'RESEND_API_KEY' | 'SMTP_URL' | 'EMAIL_FROM' | 'EMAIL_REPLY_TO' | 'DEFAULT_TENANT_SLUG'>;

// EMAIL_MODE=test: nothing leaves the server; the rendered message is kept for staff to preview in the panel.
export function createCaptureEmailDriver(params: { readonly database: Database; readonly tenants: Pick<TenantsService, 'findBySlug'>; readonly tenantSlug: string }): EmailDriverPort {
  return {
    driver: CAPTURE_DRIVER_NAME,
    async send(message: SendEmailParams): Promise<DeliveryAttemptResult> {
      const tenant = await params.tenants.findBySlug(params.tenantSlug);
      const [row] = await params.database.insert(emailOutbox).values({
        tenantId: tenant.id, toAddress: message.to, subject: message.subject, html: message.html, textBody: message.text,
        attachments: (message.attachments ?? []).map((attachment) => ({ filename: attachment.filename, contentType: attachment.contentType, url: attachment.url })),
      }).returning({ id: emailOutbox.id });
      return { outcome: 'sent', ...(row ? { providerMessageId: row.id } : {}) };
    },
  };
}

// The published e-mail provider has no inline (cid) attachment yet: until it does, the live driver swaps the logo for plain text instead of sending a broken image.
export function withoutInlineLogo(driver: EmailDriverPort): EmailDriverPort {
  return {
    driver: driver.driver,
    send: (message) => driver.send({
      ...message,
      html: message.html.replace(LOGO_IMG_PATTERN, ''),
      ...(message.attachments ? { attachments: message.attachments.filter((attachment) => !attachment.filename.startsWith(LOGO_FILENAME_PREFIX)) } : {}),
    }),
  };
}

export function createLiveEmailDriver(environment: EmailEnvironment): EmailDriverPort {
  const from = environment.EMAIL_FROM ?? '';
  const provider = environment.EMAIL_PROVIDER === EMAIL_PROVIDER.SMTP
    ? createEmailProvider({ driver: EMAIL_DRIVER.SMTP, from, ...(environment.SMTP_URL ? { smtpUrl: environment.SMTP_URL } : {}) })
    : createEmailProvider({ driver: EMAIL_DRIVER.RESEND, from, ...(environment.RESEND_API_KEY ? { apiKey: environment.RESEND_API_KEY } : {}) });
  const replyTo = environment.EMAIL_REPLY_TO;
  return replyTo ? { driver: provider.driver, send: (message) => provider.send({ replyTo, ...message }) } : provider;
}

export function selectEmailDriver(params: { readonly environment: EmailEnvironment; readonly appEnvironment: AppEnvironment; readonly database: Database; readonly tenants: Pick<TenantsService, 'findBySlug'> }): EmailDriverPort {
  const { environment } = params;
  const base = environment.EMAIL_MODE === EMAIL_MODE.TEST
    ? createCaptureEmailDriver({ database: params.database, tenants: params.tenants, tenantSlug: environment.DEFAULT_TENANT_SLUG })
    : withoutInlineLogo(createLiveEmailDriver(environment));
  return withEnvironmentMark(base, params.appEnvironment);
}
