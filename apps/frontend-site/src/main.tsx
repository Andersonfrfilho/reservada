// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { CURRENT_LOCALE } from './i18n/currentLocale';
import { loadMessages } from './i18n/loadMessages';
import { captureAttribution } from './lib/attribution';
import { captureClaimToken } from './lib/claimToken';
import { captureGoogleReturn } from './lib/googleReturn';
import { initBrowserErrorTracking } from './lib/errorTracking';
import { loadExchangeRates } from './lib/exchangeRates';
import { fetchSiteConfig } from './lib/tenant';
import '../../api/src/shared/theme/fonts/fonts.css';
import './styles/motion-tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/forms.css';
import './styles/account.css';
import './styles/showcase/styles.css';
import './styles/showcase/icons.css';
import './styles/showcase/motion.css';
import './styles/showcase/landing.css';
import './styles/showcase/booking-fields.css';
import './styles/showcase/booking-checkout.css';
import './styles/showcase/gallery.css';
import './styles/showcase/landing-chat.css';
import './styles/showcase/fab-peek.css';
import './styles/showcase/ambient.css';
import './styles/showcase/offers.css';
import './styles/showcase/services.css';
import './styles/showcase/portal.css';
import './styles/showcase/modal-motion.css';
import './styles/showcase/ada-attribution.css';
import './styles/showcase/detail.css';
import './styles/showcase/photo-placeholder.css';
import './styles/showcase/restaurant-detail.css';
import './styles/showcase/table-booking.css';
import './styles/showcase/table-menu.css';
import './styles/showcase/select-menu.css';
import './styles/showcase/products.css';
import './styles/showcase/app.css';
import './styles/showcase/account.css';
import './styles/showcase/google-calendar-card.css';
import './styles/locale.css';

captureClaimToken();
captureGoogleReturn();
// Before the first render: child effects (the WhatsApp links asking for the code) run before any parent effect.
captureAttribution({ search: window.location.search, pathname: window.location.pathname });

// A rebuild replaces the hashed chunks: a tab opened before it reloads once instead of rendering a blank screen.
const CHUNK_RELOAD_KEY = 'chunk-reload-at';
window.addEventListener('vite:preloadError', (event) => {
  const lastReloadAt = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0);
  if (Date.now() - lastReloadAt < 10_000) return;
  event.preventDefault();
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  window.location.reload();
});

// The visitor's language comes from the URL; its texts load before the first render so nothing flashes in Portuguese.
async function start(): Promise<void> {
  // The DSN arrives with the company's first byte; a failed config fetch only means no error tracking.
  void fetchSiteConfig().then((config) => initBrowserErrorTracking({ configuration: { dsn: config.sentryDsn, environment: config.environment } })).catch(() => undefined);
  await Promise.all([loadMessages(CURRENT_LOCALE), loadExchangeRates()]);
  document.documentElement.lang = CURRENT_LOCALE;
  const rootElement = document.getElementById('root');
  if (rootElement === null) throw new Error('Root element not found');
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
