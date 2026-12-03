// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from '@/App';
import { AuthProvider } from '@/auth/AuthContext';
import { TenantBrandProvider } from '@/brand/TenantBrandContext';
import { initBrowserErrorTracking } from '@/lib/errorTracking';
import { EnvironmentBanner } from '@/ui/EnvironmentBanner';
import { ConfirmProvider } from '@/ui/ConfirmProvider';
import { ToastProvider } from '@/ui/Toast';

import '../../api/src/shared/theme/fonts/fonts.css';
import '@/styles/tailwind.css';
import '@/styles/motion.css';
import '@/styles/base.css';
import '@/styles/ui.css';
import '@/styles/fieldTokens.css';
import '@/ui/listBar.css';

// A rebuild replaces the hashed chunks: a tab opened before it reloads once instead of rendering a blank screen.
const CHUNK_RELOAD_KEY = 'chunk-reload-at';
window.addEventListener('vite:preloadError', (event) => {
  const lastReloadAt = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0);
  if (Date.now() - lastReloadAt < 10_000) return;
  event.preventDefault();
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  window.location.reload();
});

// The DSN is runtime config from the api (never compiled in); a failed fetch only means no error tracking.
fetch('/v1/public/site-config')
  .then(async (response) => ((await response.json()) as { readonly data: { readonly sentryDsn?: string | null; readonly environment: string } }).data)
  .then((config) => initBrowserErrorTracking({ configuration: { dsn: config.sentryDsn, environment: config.environment } }))
  .catch(() => undefined);

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter basename="/painel">
      <ToastProvider>
        <ConfirmProvider>
          <TenantBrandProvider>
            <AuthProvider>
              <EnvironmentBanner />
              <App />
            </AuthProvider>
          </TenantBrandProvider>
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
