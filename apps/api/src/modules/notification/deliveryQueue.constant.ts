// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const DELIVERY_QUEUE_TABLE = 'notification_queue_jobs';

// One delivery is tried at most this many times: the module reads it for the retry and the send history shows "2 de 5".
export const DELIVERY_RETRY_ATTEMPTS = 5;
export const DELIVERY_RETRY_BACKOFF_SECONDS = 30;

export const QUEUE_JOB_STATUS = { PENDING: 'pending', DONE: 'done', FAILED: 'failed' } as const;
