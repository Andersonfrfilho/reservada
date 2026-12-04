// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Service worker of the guest site: shows the reservation and order notices with the site closed and opens the guest area on click.
// It has no fetch handler on purpose: pages and API answers are never cached here.
const FALLBACK_TITLE = 'Novo aviso';
const SCOPE_PATH = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function readPayload(event) {
  try {
    return event.data ? event.data.json() : {};
  } catch {
    return {};
  }
}

// Only a path inside this site: a notice never sends the guest to another address.
function siteUrlOf(data) {
  const path = data && typeof data.url === 'string' ? data.url : '';
  const relative = path.startsWith('/') && !path.startsWith('//') ? path.slice(1) : 'conta';
  return `${SCOPE_PATH}${relative}`;
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  const data = payload.data || {};
  event.waitUntil(self.registration.showNotification(payload.title || FALLBACK_TITLE, {
    body: payload.body || '',
    tag: data.notificationId,
    icon: `${SCOPE_PATH}favicon.svg`,
    data: { url: siteUrlOf(data) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => client.url.startsWith(`${self.location.origin}${SCOPE_PATH}`));
    if (!open) return self.clients.openWindow(target);
    await open.navigate(target);
    return open.focus();
  })());
});
