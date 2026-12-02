// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorPort } from '@adatechnology/content-contracts';
import { CONTENT_RATE_LIMITED_OPERATIONS } from '@adatechnology/content-module';
import type { HttpResult, ModuleRoute, ModuleRouteTable } from '@adatechnology/module-http';

import { createRateLimiter } from '@/infra/http/rateLimiter';
import { RateLimitedError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import {
  AUTHORING_PER_ACCOUNT_LIMIT, AUTHORING_PER_IP_LIMIT, COMMUNITY_RATE_LIMITED_MESSAGE, REPORT_OPERATIONS, REPORT_PER_IP_LIMIT, UPLOAD_OPERATIONS,
  UPLOAD_PER_ACCOUNT_LIMIT, UPLOAD_PER_IP_LIMIT,
} from './communityRateLimit.constant';

const UNKNOWN_IP = 'unknown';
const RATE_LIMITED_STATUS = 429;

function rateLimitedResult(error: RateLimitedError): HttpResult {
  return {
    kind: 'json', status: RATE_LIMITED_STATUS, headers: { 'Retry-After': String(error.retryAfterSeconds), 'Cache-Control': 'no-store' },
    body: { error: { code: ERROR_CODES.RATE_LIMITED, message: COMMUNITY_RATE_LIMITED_MESSAGE } },
  };
}

// The module only lists which operations to limit; the app owns the limiter, so the wrapper lives here.
export function applyCommunityRateLimits(params: { readonly routes: ModuleRouteTable; readonly communityAuthor: CommunityAuthorPort }): ModuleRouteTable {
  const reportPerIp = createRateLimiter(REPORT_PER_IP_LIMIT);
  const authoringLimiters = { perIp: createRateLimiter(AUTHORING_PER_IP_LIMIT), perAccount: createRateLimiter(AUTHORING_PER_ACCOUNT_LIMIT) };
  const uploadLimiters = { perIp: createRateLimiter(UPLOAD_PER_IP_LIMIT), perAccount: createRateLimiter(UPLOAD_PER_ACCOUNT_LIMIT) };

  // Every limited operation that is neither a report nor an upload is authoring.
  async function consume(request: { readonly operationId: string; readonly ip: string; readonly headers: Readonly<Record<string, string>> }): Promise<void> {
    if (REPORT_OPERATIONS.some((operation) => operation === request.operationId)) return reportPerIp.consume(request.ip);
    const limiters = UPLOAD_OPERATIONS.some((operation) => operation === request.operationId) ? uploadLimiters : authoringLimiters;
    limiters.perIp.consume(request.ip);
    const author = await params.communityAuthor.resolveAuthor({ headers: request.headers });
    if (author) limiters.perAccount.consume(`${author.companyId}:${author.accountId}`);
  }

  return params.routes.map((route): ModuleRoute => {
    const isLimited = CONTENT_RATE_LIMITED_OPERATIONS.some((operation) => operation === route.operationId);
    if (!isLimited) return route;
    return {
      ...route,
      handler: async (context) => {
        try {
          await consume({ operationId: route.operationId, ip: context.ip ?? UNKNOWN_IP, headers: context.headers });
        } catch (error) {
          if (error instanceof RateLimitedError) return rateLimitedResult(error);
          throw error;
        }
        return route.handler(context);
      },
    };
  });
}
