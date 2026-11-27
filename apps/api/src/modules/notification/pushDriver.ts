// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PushDriverPort } from '@adatechnology/notification-contracts';
import { createWebPushProvider } from '@adatechnology/push-provider';

import type { Environment } from '@/config/environment';

type PushEnvironment = Pick<Environment, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>;

// Without the VAPID pair there is no push channel at all: the bell hides the toggle and staff notices go to the inbox only.
export function selectPushDriver(environment: PushEnvironment): PushDriverPort | undefined {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = environment;
  if (!publicKey || !privateKey || !subject) return undefined;
  return createWebPushProvider({ vapidKeys: { publicKey, privateKey, subject } });
}
