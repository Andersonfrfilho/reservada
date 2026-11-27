// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { PhoneVerificationStart } from '../api/types';
import { PhoneVerificationCard } from '../components/account/PhoneVerificationCard';
import { AuthTabs } from '../components/AuthTabs';
import { BrandImage } from '../components/BrandImage';
import { EmailConfirmationBanner } from '../components/EmailConfirmationBanner';
import { useGuest } from '../context/GuestContext';
import { useSiteName } from '../context/SiteContext';
import { useReservationClaim } from '../hooks/useReservationClaim';
import { LegalLinks } from '../legal/LegalLinks';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';
import { AccountTabs } from './AccountTabs';

// Prototype account page: own header, login card, then the guest's bookings. Pacote A has no chat tab nor profile editing.
export function AccountPage(): ReactNode {
  const { guest, isChecking, logout } = useGuest();
  const siteName = useSiteName();
  const claim = useReservationClaim({ isChecking, isLoggedIn: guest !== undefined });
  const [pendingVerification, setPendingVerification] = useState<PhoneVerificationStart | undefined>(undefined);
  const isClaiming = claim.status === 'claiming';
  useEffect(() => {
    document.title = `Minha conta — ${siteName}`;
  }, [siteName]);
  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={`Voltar ao site de ${siteName}`}>
          <BrandImage variant="mark" alt="" /><span>{siteName}</span>
        </Link>
        {guest !== undefined && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void logout()}><Icon name="log-out" /><span>Sair</span></button>
        )}
      </header>
      <main className="account-main" id="accountMain">
        {isChecking && <p className="showcase-state" role="status">Verificando sua sessão…</p>}
        {!isChecking && guest === undefined && (
          <section className="login-card" aria-labelledby="loginTitle">
            <BrandImage variant="logo" className="login-logo" alt={`Logotipo de ${siteName}`} />
            <h1 id="loginTitle">Área do hóspede</h1>
            {claim.status === 'waiting-login' && (
              <p className="empty-note" role="status"><Icon name="receipt" />Entre ou crie sua conta para ver a reserva que você fez pelo WhatsApp.</p>
            )}
            <AuthTabs />
          </section>
        )}
        {!isChecking && guest !== undefined && isClaiming && <p className="showcase-state" role="status">Ligando sua reserva à conta…</p>}
        {!isChecking && guest !== undefined && !isClaiming && (
          <section className="dashboard">
            <div className="welcome">
              <span className="avatar" aria-hidden="true"><Icon name="user" /></span>
              <div><p>Olá,</p><h1>{guest.name.split(' ')[0] ?? guest.name}</h1></div>
            </div>
            <EmailConfirmationBanner guest={guest} />
            {(!guest.phoneVerified || pendingVerification !== undefined) && <PhoneVerificationCard guest={guest} initial={pendingVerification} />}
            {claim.status === 'done' && <p className="empty-note" role="status"><Icon name="check-circle" />Reserva {claim.code} ligada à sua conta.</p>}
            {claim.status === 'failed' && <p className="empty-note" role="alert"><Icon name="x-circle" />{claim.message}</p>}
            <AccountTabs guest={guest} onVerificationStarted={setPendingVerification} />
          </section>
        )}
      </main>
      <footer className="site-footer"><LegalLinks /><AdaAttribution /></footer>
    </div>
  );
}
