// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Outbound ways to deliver the phone code, as `VerificationCodeSenderPort` of the SDK user-module: off unless the environment configures them.
import { PHONE_VERIFICATION_METHOD, type DeliveryAttemptResult, type VerificationCodeSenderPort } from '@adatechnology/user-contracts';

import type { Environment } from '@/config/environment';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('guest-verification');
const NON_DIGITS = /\D/g;

export type VerificationSender = VerificationCodeSenderPort;

function toDeliveryResult(response: Response | undefined): DeliveryAttemptResult {
  if (response?.ok) return { outcome: 'sent' };
  return { outcome: 'retriable', errorCode: `HTTP_${String(response?.status ?? 'NETWORK')}` };
}

// WhatsApp authentication template with the copy-code button. The published `sendTemplate` of the SDK only carries body
// parameters, so this posts to the Graph API with the button component itself.
export function createWhatsappTemplateSender(params: { readonly environment: Environment; readonly graphBaseUrl?: string | undefined; readonly fetchFn?: typeof fetch }): VerificationSender | undefined {
  const { environment } = params;
  const templateName = environment.PHONE_VERIFICATION_TEMPLATE_NAME;
  if (!templateName || !environment.META_ACCESS_TOKEN || !environment.META_PHONE_NUMBER_ID) return undefined;
  const fetchFn = params.fetchFn ?? fetch;
  const baseUrl = params.graphBaseUrl ?? 'https://graph.facebook.com';
  return {
    channel: PHONE_VERIFICATION_METHOD.WHATSAPP_TEMPLATE,
    async send({ code, destination }) {
      const parameters = [{ type: 'text', text: code }];
      const response = await fetchFn(`${baseUrl}/${environment.META_API_VERSION}/${environment.META_PHONE_NUMBER_ID}/messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${environment.META_ACCESS_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to: destination.replace(NON_DIGITS, ''), type: 'template',
          template: { name: templateName, language: { code: environment.PHONE_VERIFICATION_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters }, { type: 'button', sub_type: 'url', index: '0', parameters }] },
        }),
      }).catch(() => undefined);
      if (!response?.ok) logger.warn('whatsapp template code was not sent', { status: response?.status });
      return toDeliveryResult(response);
    },
  };
}

export function createTwilioSender(params: { readonly environment: Environment; readonly fetchFn?: typeof fetch }): VerificationSender | undefined {
  const { SMS_TWILIO_ACCOUNT_SID: accountSid, SMS_TWILIO_AUTH_TOKEN: authToken, SMS_TWILIO_FROM: from } = params.environment;
  if (!accountSid || !authToken || !from) return undefined;
  const fetchFn = params.fetchFn ?? fetch;
  return {
    channel: PHONE_VERIFICATION_METHOD.SMS,
    async send({ code, destination, expiresInSeconds }) {
      const response = await fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: `+${destination.replace(NON_DIGITS, '')}`, From: from, Body: `Seu código de verificação é ${code}. Vale por ${Math.max(1, Math.round(expiresInSeconds / 60))} minutos.` }),
      }).catch(() => undefined);
      if (!response?.ok) logger.warn('sms code was not sent', { status: response?.status });
      return toDeliveryResult(response);
    },
  };
}
