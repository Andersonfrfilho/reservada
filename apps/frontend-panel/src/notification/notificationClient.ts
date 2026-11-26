// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createNotificationClient } from '@adatechnology/notification-client';

import { currentAccessToken, refreshSession } from '@/api/http';

const HTTP_UNAUTHORIZED = 401;

function withToken(init: RequestInit | undefined, token: string | undefined): RequestInit {
  const headers = new Headers(init?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers, credentials: 'same-origin' };
}

// Same session handling as the rest of the panel: an expired access token is renewed once and the call repeated.
const authenticatedFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, withToken(init, currentAccessToken()));
  if (response.status !== HTTP_UNAUTHORIZED) return response;
  const renewed = await refreshSession();
  return renewed ? fetch(input, withToken(init, renewed)) : response;
};

// Only the template routes are mounted by the API (robot texts and reservation replies).
export const notificationClient = createNotificationClient({ baseUrl: '/v1', fetchImpl: authenticatedFetch });
