// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const PREFERENCE_KEY = 'reservada.guestNotices';

export type BrowserNoticeState = 'unsupported' | 'blocked' | 'off' | 'on';

function isSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(PREFERENCE_KEY) === 'on';
  } catch {
    return false;
  }
}

// On only when the guest asked for it here and the browser allows it; a choice the browser blocked is shown as blocked, never asked again by itself.
export function browserNoticeState(): BrowserNoticeState {
  if (!isSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && readPreference() ? 'on' : 'off';
}

// Asked only from the guest's click.
export async function enableBrowserNotices(): Promise<BrowserNoticeState> {
  if (!isSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  try {
    window.localStorage.setItem(PREFERENCE_KEY, 'on');
  } catch {
    return 'on';
  }
  return 'on';
}

// Only while the tab is not in front: on screen, the page's own notice is enough.
export function showBrowserNotice(params: { readonly title: string; readonly body: string }): void {
  if (browserNoticeState() !== 'on' || document.visibilityState === 'visible') return;
  try {
    new Notification(params.title, { body: params.body, tag: params.body });
  } catch {
    // Some mobile browsers only notify through a service worker: the page notice still shows when the guest comes back.
  }
}
