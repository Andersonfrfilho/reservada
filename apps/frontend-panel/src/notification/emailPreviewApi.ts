// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EmailPreviewRequest, EmailPreviewResult } from '@adatechnology/notification-ui';

import { request } from '@/api/http';

// The API renders the model with the same renderer that sends the e-mail, using this company's own name, package, brand and logo.
export function loadEmailPreview(params: EmailPreviewRequest): Promise<EmailPreviewResult> {
  return request<EmailPreviewResult>('/mail-templates/preview', { method: 'POST', body: { key: params.key, locale: params.locale, body: params.body, ...(params.subject ? { subject: params.subject } : {}) } });
}
