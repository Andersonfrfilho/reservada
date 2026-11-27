// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const SERVICE_WORKER_PATH = '/painel/sw.js';
const SERVICE_WORKER_SCOPE = '/painel/';

export function canUseWebPush(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// Registered when the bell mounts (no prompt): the permission itself is asked only from the click on the switch.
export async function registerPanelServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (!canUseWebPush()) return undefined;
  try {
    return await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: SERVICE_WORKER_SCOPE });
  } catch {
    return undefined;
  }
}
