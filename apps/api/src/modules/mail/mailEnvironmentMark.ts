// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EmailDriverPort, SendEmailParams } from '@adatechnology/notification-contracts';
import { escapeEmailHtml } from '@adatechnology/notification-contracts';

import type { AppEnvironment } from '@/config/environment';

import { ENVIRONMENT_BANNER_STYLE, ENVIRONMENT_BANNER_TEXT, ENVIRONMENT_HEADER, ENVIRONMENT_SUBJECT_PREFIX, ENVIRONMENT_TAG } from './mail.constant';

type MarkableEmail = { readonly subject: string; readonly html: string; readonly text: string };

const BANNER_ATTRIBUTE = 'data-environment-banner';
const BODY_OPEN_PATTERN = /<body\b[^>]*>/i;
const BANNER_TEXT_LINE = `[${ENVIRONMENT_BANNER_TEXT}]`;

export function isMarkedEnvironment(appEnvironment: AppEnvironment): boolean {
  return appEnvironment !== 'production';
}

export function buildEnvironmentBannerHtml(): string {
  const { background, color, border } = ENVIRONMENT_BANNER_STYLE;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BANNER_ATTRIBUTE}="true"><tr>`
    + `<td align="center" style="padding:8px 12px;background:${background};color:${color};border-bottom:1px solid ${border};font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;font-weight:bold;text-align:center;">${escapeEmailHtml(ENVIRONMENT_BANNER_TEXT)}</td></tr></table>`;
}

function markHtml(html: string): string {
  if (html.includes(BANNER_ATTRIBUTE)) return html;
  const banner = buildEnvironmentBannerHtml();
  const bodyOpen = BODY_OPEN_PATTERN.exec(html);
  if (!bodyOpen) return banner + html;
  const insertAt = bodyOpen.index + bodyOpen[0].length;
  return html.slice(0, insertAt) + banner + html.slice(insertAt);
}

// Same rule as `markEmailForEnvironment` of notification-contracts (PR adatechnology-packages#48); swap for it once published. Idempotent, so a resend never doubles the mark.
export function markEmailForEnvironment<TEmail extends MarkableEmail>(message: TEmail): TEmail {
  return {
    ...message,
    subject: message.subject.startsWith(ENVIRONMENT_SUBJECT_PREFIX) ? message.subject : ENVIRONMENT_SUBJECT_PREFIX + message.subject,
    html: markHtml(message.html),
    text: message.text.startsWith(BANNER_TEXT_LINE) ? message.text : `${BANNER_TEXT_LINE}\n\n${message.text}`,
  };
}

type TaggedEmail = SendEmailParams & { readonly tags?: Readonly<Record<string, string>>; readonly headers?: Readonly<Record<string, string>> };

// Everything sent (or captured) outside production is marked and tagged here, so the preview (same function) shows exactly what leaves.
export function withEnvironmentMark(driver: EmailDriverPort, appEnvironment: AppEnvironment): EmailDriverPort {
  if (!isMarkedEnvironment(appEnvironment)) return driver;
  return {
    driver: driver.driver,
    send: (message) => {
      const tagged: TaggedEmail = { ...message, tags: { ...(message as TaggedEmail).tags, [ENVIRONMENT_TAG]: appEnvironment }, headers: { ...(message as TaggedEmail).headers, [ENVIRONMENT_HEADER]: appEnvironment } };
      return driver.send(markEmailForEnvironment(tagged));
    },
  };
}
