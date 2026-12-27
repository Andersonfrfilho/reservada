// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ChannelSyncError, CHANNEL_SYNC_ERROR_CODES } from '@adatechnology/scheduling-contracts';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { createLogger } from '@/shared/logging/logger';

import type { ChannelBookingApplier } from './channelBookingApplier';
import { CHANNEL_WEBHOOK_PATH } from './channelConnection.constant';
import type { ChannelConnectionService, OpenedChannel } from './channelConnection.service';

const logger = createLogger('channel-webhook');
const TAG = 'Portais';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBHOOK_MAX_BYTES = 64 * 1024;
const HTTP_PAYLOAD_TOO_LARGE = 413;
// The site in front of the API gives up at 15 s: a notice this slow is logged with where the time went.
const SLOW_NOTICE_MS = 5_000;
// Beds24 may send a burst when a calendar is edited: a generous ceiling per address. A wrong secret is a guess and spends a tight one.
const webhookLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const wrongSecretLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

class ChannelWebhookSecretInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE, message: 'Segredo do aviso inválido', status: 401 });
  }
}

export const buildChannelWebhookUrl = (params: { readonly publicBaseUrl: string; readonly companyId: string }): string => `${params.publicBaseUrl.replace(/\/$/, '')}${CHANNEL_WEBHOOK_PATH}?company=${params.companyId}`;

type ChannelWebhookNotice = Parameters<OpenedChannel['provider']['handleBookingWebhook']>[0];
type Dependencies = { readonly connections: Pick<ChannelConnectionService, 'openAll'>; readonly applier: Pick<ChannelBookingApplier, 'apply'> };

// Public and fail-closed. The company comes from the address, the secret (header `x-beds24-webhook-secret` or `?secret=`) is one property's: it names which of the company's
// connections is speaking (never the property id written in the body). The provider compares it in constant time and reads the booking back from the API (the notice carries no trust), then the booking goes through the same applier as the reconciliation, so a repeated notice changes nothing.
export function buildChannelWebhookRoutes({ connections, applier }: Dependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: CHANNEL_WEBHOOK_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aviso de reserva da Beds24 (segredo da propriedade no cabeçalho x-beds24-webhook-secret ou em ?secret=)',
      handler: async (context) => {
        const companyId = context.url.searchParams.get('company') ?? '';
        if (!UUID_PATTERN.test(companyId)) throw new NotFoundError('Rota');
        wrongSecretLimiter.check(context.ip);
        webhookLimiter.consume(context.ip);
        const channels = await connections.openAll(companyId);
        if (channels.length === 0) throw new NotFoundError('Rota');
        if (context.rawBody.length > WEBHOOK_MAX_BYTES) return { status: HTTP_PAYLOAD_TOO_LARGE, data: null };
        const notice = { headers: Object.fromEntries(context.request.headers), query: Object.fromEntries(context.url.searchParams), rawBody: context.rawBody };
        try {
          const startedAt = performance.now();
          const { connectionId, outcome } = await readNotice({ channels, notice });
          const readMs = Math.round(performance.now() - startedAt);
          if (outcome.outcome === 'booking') await applier.apply({ tenantId: companyId, connectionId, bookings: [outcome.booking] });
          else logger.info('channel notice ignored', { tenantId: companyId, connectionId, reason: outcome.reason });
          const totalMs = Math.round(performance.now() - startedAt);
          if (totalMs >= SLOW_NOTICE_MS) logger.warn('slow channel notice', { tenantId: companyId, connectionId, readMs, applyMs: totalMs - readMs });
          return { data: { received: true } };
        } catch (error) {
          throw translate({ error, ip: context.ip });
        }
      },
    }),
  ];
}

const isWrongSecret = (error: unknown): boolean => error instanceof ChannelSyncError && error.code === CHANNEL_SYNC_ERROR_CODES.WEBHOOK_REJECTED;

// Each provider checks its own secret before anything else, so only the connection whose secret matches ever calls Beds24. No match = the refusal of the last one.
async function readNotice(params: { readonly channels: readonly OpenedChannel[]; readonly notice: ChannelWebhookNotice }): Promise<{ readonly connectionId: string; readonly outcome: Awaited<ReturnType<OpenedChannel['provider']['handleBookingWebhook']>> }> {
  let refusal: unknown;
  for (const { row, provider } of params.channels) {
    try {
      return { connectionId: row.id, outcome: await provider.handleBookingWebhook(params.notice) };
    } catch (error) {
      if (!isWrongSecret(error)) throw error;
      refusal = error;
    }
  }
  throw refusal;
}

function translate(params: { readonly error: unknown; readonly ip: string }): unknown {
  const { error } = params;
  if (!(error instanceof ChannelSyncError)) return error;
  if (isWrongSecret(error)) {
    wrongSecretLimiter.consume(params.ip);
    return new ChannelWebhookSecretInvalidError();
  }
  return error.isTemporary ? error : new ValidationError('Aviso inválido');
}
