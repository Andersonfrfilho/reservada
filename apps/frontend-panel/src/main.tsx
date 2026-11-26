// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from '@/App';
import { AuthProvider } from '@/auth/AuthContext';
import { TenantBrandProvider } from '@/brand/TenantBrandContext';
import { EnvironmentBanner } from '@/ui/EnvironmentBanner';
import { ConfirmProvider } from '@/ui/ConfirmProvider';
import { ToastProvider } from '@/ui/Toast';

import '@/styles/tailwind.css';
import '@/styles/motion.css';
import '@/styles/base.css';
import '@/styles/ui.css';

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
