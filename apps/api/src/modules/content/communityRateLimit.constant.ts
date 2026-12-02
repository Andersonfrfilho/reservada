// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ContentRateLimitedOperation } from '@adatechnology/content-module';

const HOUR_IN_MILLISECONDS = 60 * 60_000;

export const REPORT_OPERATIONS: readonly ContentRateLimitedOperation[] = ['createPostReport'];

export const AUTHORING_PER_ACCOUNT_LIMIT = { limit: 20, windowMs: HOUR_IN_MILLISECONDS } as const;
export const AUTHORING_PER_IP_LIMIT = { limit: 60, windowMs: HOUR_IN_MILLISECONDS } as const;
export const UPLOAD_OPERATIONS: readonly ContentRateLimitedOperation[] = ['uploadCommunityImage'];

export const UPLOAD_PER_ACCOUNT_LIMIT = { limit: 60, windowMs: HOUR_IN_MILLISECONDS } as const;
export const UPLOAD_PER_IP_LIMIT = { limit: 120, windowMs: HOUR_IN_MILLISECONDS } as const;
export const REPORT_PER_IP_LIMIT = { limit: 5, windowMs: HOUR_IN_MILLISECONDS } as const;

export const COMMUNITY_RATE_LIMITED_MESSAGE = 'Muitas tentativas em pouco tempo. Aguarde um pouco e tente novamente.';
