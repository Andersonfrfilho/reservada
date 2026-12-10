// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { PhoneVerificationStart } from '../api/types';
import { ActivationCard } from '../components/account/ActivationCard';
import { AuthTabs } from '../components/AuthTabs';
import { BrandImage } from '../components/BrandImage';
import { useGuest } from '../context/GuestContext';
import { t } from '../i18n/messages';
import { useSiteName } from '../context/SiteContext';
import { useReservationClaim } from '../hooks/useReservationClaim';
import { LegalLinks } from '../legal/LegalLinks';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import { Icon } from '../showcase/components/Icon';
import { GuestChat } from '../chat/GuestChat';
import { GuestAvatar } from '../components/account/GuestAvatar';
import { AccountTabs } from './AccountTabs';

// Account page: own header, login card, then the guest's bookings and the chat with the robot and the team (guest-area conversation).
export function AccountPage(): ReactNode {
  const { guest, isChecking, logout } = useGuest();
  const siteName = useSiteName();
  const claim = useReservationClaim({ isChecking, isLoggedIn: guest !== undefined });
  const [pendingVerification, setPendingVerification] = useState<PhoneVerificationStart | undefined>(undefined);
  const isClaiming = claim.status === 'claiming';
  useEffect(() => {
    document.title = t('account.page.title', { siteName });
  }, [siteName]);
  return (
    <div className="showcase account-page js-motion">
      <header className="account-header">
        <Link className="account-brand" to="/" aria-label={t('account.page.backToSite', { siteName })}>
          <BrandImage variant="mark" alt="" /><span>{siteName}</span>
        </Link>
        {guest !== undefined && (
          <Link className="btn btn-ghost btn-small account-back" to="/#hospedagem"><Icon name="arrow-left" /><span>{t('account.page.reserveAgainShort')}</span></Link>
        )}
        {guest !== undefined && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void logout()}><Icon name="log-out" /><span>{t('account.page.logout')}</span></button>
        )}
      </header>
      <main className="account-main" id="accountMain">
        {isChecking && <p className="showcase-state" role="status">{t('account.page.checkingSession')}</p>}
        {!isChecking && guest === undefined && (
          <section className="login-card" aria-labelledby="loginTitle">
            <BrandImage variant="logo" className="login-logo" alt={t('account.page.logoAlt', { siteName })} />
            <h1 id="loginTitle">{t('account.page.guestArea')}</h1>
            {claim.status === 'waiting-login' && (
              <p className="empty-note" role="status"><Icon name="receipt" />{t('account.page.claimWaitingLogin')}</p>
            )}
            <AuthTabs />
          </section>
        )}
        {!isChecking && guest !== undefined && isClaiming && <p className="showcase-state" role="status">{t('account.page.claiming')}</p>}
        {!isChecking && guest !== undefined && !isClaiming && (
          <section className="dashboard">
            <div className="welcome">
              <GuestAvatar guest={guest} className={guest.isActivated ? 'avatar' : 'avatar has-pending'} />
              <div><p>{t('account.page.hello')}</p><h1>{guest.name.split(' ')[0] ?? guest.name}</h1>{!guest.isActivated && <p className="welcome-pending">{t('account.page.pendingActivation')}</p>}</div>
            </div>
            <ActivationCard guest={guest} verification={pendingVerification} />
            {claim.status === 'done' && <p className="empty-note" role="status"><Icon name="check-circle" />{t('account.page.claimDone', { code: claim.code })}</p>}
            {claim.status === 'failed' && <p className="empty-note" role="alert"><Icon name="x-circle" />{claim.message}</p>}
            <AccountTabs guest={guest} onVerificationStarted={setPendingVerification} />
            <GuestChat />
          </section>
        )}
      </main>
      <footer className="site-footer"><LegalLinks /><AdaAttribution /></footer>
    </div>
  );
}
