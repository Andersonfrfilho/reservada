// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ValidationError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';
import { reportUnexpectedError } from '@/shared/observability/errorTracking';

const logger = createLogger('captcha');
export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5_000;
export const CAPTCHA_FIELD = 'captchaToken';
export const CAPTCHA_MESSAGE = 'Confirme que você não é um robô e envie de novo';

export type CaptchaFetch = (input: string, init: RequestInit) => Promise<Response>;

export type CaptchaVerifier = {
  // Refuses (400 on `captchaToken`) a missing or rejected token. Does nothing when the captcha is off.
  readonly assertHuman: (params: { readonly token: string | undefined; readonly ip: string }) => Promise<void>;
};

const verifyResponseSchema = z.object({ success: z.boolean() }).passthrough();

// Cloudflare Turnstile, optional per deploy: without TURNSTILE_SECRET_KEY nothing is checked (dev, test, a company that does not want it).
// A token Cloudflare rejects is refused. Cloudflare itself unreachable lets the request through (logged and reported): a guest must not lose
// the booking because a third party is down, and the persistent rate limit and the per-network hold cap still apply.
export function createCaptchaVerifier(params: { readonly secretKey: string | undefined; readonly fetch?: CaptchaFetch | undefined }): CaptchaVerifier {
  const { secretKey } = params;
  if (!secretKey) return { assertHuman: async () => undefined };
  const send = params.fetch ?? ((input, init) => fetch(input, init));
  return {
    assertHuman: async ({ token, ip }) => {
      if (!token || token.length > 2048) throw new ValidationError(CAPTCHA_MESSAGE, { field: CAPTCHA_FIELD });
      const body = new URLSearchParams({ secret: secretKey, response: token, ...(ip ? { remoteip: ip } : {}) });
      let parsed: z.infer<typeof verifyResponseSchema>;
      try {
        const response = await send(TURNSTILE_VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS) });
        if (response.status >= 500) throw new Error(`captcha verify status ${response.status}`);
        parsed = verifyResponseSchema.parse(await response.json());
      } catch (error) {
        logger.warn('captcha verify unavailable, request let through', { error: error instanceof Error ? error.name : 'unknown' });
        reportUnexpectedError(error);
        return;
      }
      if (!parsed.success) throw new ValidationError(CAPTCHA_MESSAGE, { field: CAPTCHA_FIELD });
    },
  };
}
