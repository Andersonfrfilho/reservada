// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const NOTICE_SESSION_KEY = 'reservada:menu-notice-seen';

// Once per browser session; a blocked storage only means the notice may show again.
export function wasMenuNoticeSeen(): boolean {
  try {
    return window.sessionStorage.getItem(NOTICE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markMenuNoticeSeen(): void {
  try {
    window.sessionStorage.setItem(NOTICE_SESSION_KEY, '1');
  } catch {
    // storage blocked: the notice shows again next visit
  }
}
