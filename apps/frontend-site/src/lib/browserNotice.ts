// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { publicApi } from '../api/publicApi';
import { SITE_ASSET_PREFIX } from './constants';

const PREFERENCE_KEY = 'reservada.guestNotices';
const SERVICE_WORKER_PATH = `${SITE_ASSET_PREFIX}sw.js`;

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
    // Private windows refuse storage: the notices still work while the page is open.
  }
  await subscribeToPush();
  return 'on';
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = window.atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

// Notices with the site closed: the browser's push service delivers them to the service worker. Best effort; without push (iOS outside the home screen, key not set) the in-page notices remain.
export async function subscribeToPush(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const { key } = await publicApi.fetchPushPublicKey();
    if (!key) return;
    const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: SITE_ASSET_PREFIX });
    const ready = await navigator.serviceWorker.ready;
    const existing = await ready.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeBase64Url(key) });
    await publicApi.registerPushDevice(JSON.stringify(subscription));
  } catch {
    // Push refused or unavailable: the page's own notices keep working.
  }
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
