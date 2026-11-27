// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Service worker of the panel (scope /painel/): shows the team's web push and opens the item on click.
// It has no fetch handler on purpose: API answers are never cached here.
const PANEL_SCOPE_PATH = '/painel';
const FALLBACK_TITLE = 'Novo aviso';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function readPayload(event) {
  try {
    return event.data ? event.data.json() : {};
  } catch {
    return {};
  }
}

// Only a path inside the panel: a notice never sends the person to another site.
function panelUrlOf(data) {
  const path = data && typeof data.url === 'string' ? data.url : '';
  return path.startsWith('/') && !path.startsWith('//') ? `${PANEL_SCOPE_PATH}${path}` : `${PANEL_SCOPE_PATH}/`;
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  const data = payload.data || {};
  event.waitUntil(self.registration.showNotification(payload.title || FALLBACK_TITLE, {
    body: payload.body || '',
    tag: data.notificationId,
    icon: `${PANEL_SCOPE_PATH}/favicon.svg`,
    data: { url: panelUrlOf(data) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => client.url.startsWith(`${self.location.origin}${PANEL_SCOPE_PATH}`));
    if (!open) return self.clients.openWindow(target);
    await open.navigate(target);
    return open.focus();
  })());
});
