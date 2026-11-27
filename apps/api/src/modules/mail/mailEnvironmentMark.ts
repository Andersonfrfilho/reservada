// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EmailDriverPort, EmailEnvironmentMark, MarkableEmail } from '@adatechnology/notification-contracts';
import { markEmailForEnvironment as markEmailWithContractsRule } from '@adatechnology/notification-contracts';

import type { AppEnvironment } from '@/config/environment';

import { ENVIRONMENT_BANNER_STYLE, ENVIRONMENT_BANNER_TEXT, ENVIRONMENT_HEADER, ENVIRONMENT_SUBJECT_PREFIX, ENVIRONMENT_TAG } from './mail.constant';

const ENVIRONMENT_MARK: EmailEnvironmentMark = {
  subjectPrefix: ENVIRONMENT_SUBJECT_PREFIX,
  bannerText: ENVIRONMENT_BANNER_TEXT,
  bannerBackground: ENVIRONMENT_BANNER_STYLE.background,
  bannerColor: ENVIRONMENT_BANNER_STYLE.color,
  bannerBorder: ENVIRONMENT_BANNER_STYLE.border,
};

export function isMarkedEnvironment(appEnvironment: AppEnvironment): boolean {
  return appEnvironment !== 'production';
}

// Idempotent (contracts rule), so a resend never doubles the mark; the app only supplies its wording and colors.
export function markEmailForEnvironment<TEmail extends MarkableEmail>(message: TEmail): TEmail {
  return markEmailWithContractsRule(message, ENVIRONMENT_MARK);
}

// Everything sent (or captured) outside production is marked and tagged here, so the preview (same function) shows exactly what leaves.
export function withEnvironmentMark(driver: EmailDriverPort, appEnvironment: AppEnvironment): EmailDriverPort {
  if (!isMarkedEnvironment(appEnvironment)) return driver;
  return {
    driver: driver.driver,
    send: (message) => driver.send(markEmailForEnvironment({
      ...message,
      tags: { ...message.tags, [ENVIRONMENT_TAG]: appEnvironment },
      headers: { ...message.headers, [ENVIRONMENT_HEADER]: appEnvironment },
    })),
  };
}
