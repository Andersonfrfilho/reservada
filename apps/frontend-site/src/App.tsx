// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import { SiteLayout } from './components/SiteLayout';
import { GuestProvider } from './context/GuestContext';
import { SiteProvider } from './context/SiteContext';
import { ROUTER_BASENAME } from './lib/constants';
import { AccountPage } from './pages/AccountPage';
import { ReservationPage } from './pages/ReservationPage';

export function App(): ReactNode {
  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <SiteProvider>
        <GuestProvider>
          <Routes>
            <Route element={<SiteLayout />}>
              <Route index element={<ReservationPage />} />
              <Route path="conta" element={<AccountPage />} />
              <Route path="*" element={<ReservationPage />} />
            </Route>
          </Routes>
        </GuestProvider>
      </SiteProvider>
    </BrowserRouter>
  );
}
