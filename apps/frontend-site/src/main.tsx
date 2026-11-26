// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { captureClaimToken } from './lib/claimToken';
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
import './styles/showcase/offers.css';
import './styles/showcase/services.css';
import './styles/showcase/portal.css';
import './styles/showcase/ada-attribution.css';
import './styles/showcase/detail.css';
import './styles/showcase/photo-placeholder.css';
import './styles/showcase/restaurant-detail.css';
import './styles/showcase/select-menu.css';
import './styles/showcase/products.css';
import './styles/showcase/app.css';
import './styles/showcase/account.css';

captureClaimToken();

const rootElement = document.getElementById('root');
if (rootElement === null) throw new Error('Root element not found');
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
