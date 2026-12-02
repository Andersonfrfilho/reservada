// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const HINT_COOKIE_NAME = 'guest_session_hint';
const HINT_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function hasGuestSessionHint(cookieHeader: string): boolean {
  return cookieHeader.split(';').some((part) => part.trim() === `${HINT_COOKIE_NAME}=1`);
}

// Only a hint that a session may exist, so an anonymous visitor does not trigger a 401 on every page; the API still decides.
export function markGuestSession(): void {
  document.cookie = `${HINT_COOKIE_NAME}=1; path=/; max-age=${HINT_MAX_AGE_SECONDS}; SameSite=Lax`;
}

export function clearGuestSession(): void {
  document.cookie = `${HINT_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
}

export function readGuestSessionHint(): boolean {
  return hasGuestSessionHint(document.cookie);
}
