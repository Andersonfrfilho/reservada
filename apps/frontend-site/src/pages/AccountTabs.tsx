// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import type { GuestMe, PhoneVerificationStart } from '../api/types';
import { ChangeEmailSection } from '../components/account/ChangeEmailSection';
import { ChangePasswordSection } from '../components/account/ChangePasswordSection';
import { ChangePhoneSection } from '../components/account/ChangePhoneSection';
import { OffersConsentSection } from '../components/account/OffersConsentSection';
import { ProfileNameSection } from '../components/account/ProfileNameSection';
import { t } from '../i18n/messages';
import { DeletionRequestCard } from '../legal/DeletionRequestCard';
import { AccountBookings } from '../showcase/components/AccountBookings';
import { Icon } from '../showcase/components/Icon';

const TABS = [
  { id: 'bookings', labelKey: 'account.tabs.bookings', icon: 'calendar' },
  { id: 'profile', labelKey: 'account.tabs.profile', icon: 'user' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function ProfilePanel({ guest, onVerificationStarted }: { readonly guest: GuestMe; readonly onVerificationStarted: (verification: PhoneVerificationStart) => void }): ReactNode {
  return (
    <div className="profile-form">
      <div className="profile-column">
        <h3><Icon name="user" />{t('account.tabs.yourData')}</h3>
        {guest.cpfMasked !== null && <p className="stay-line"><Icon name="lock" />{t('account.tabs.cpfLine', { cpf: guest.cpfMasked })}</p>}
        <ProfileNameSection guest={guest} />
        <ChangeEmailSection guest={guest} />
        <ChangePhoneSection guest={guest} onVerificationStarted={onVerificationStarted} />
        <ChangePasswordSection />
        <OffersConsentSection guest={guest} />
        <DeletionRequestCard />
      </div>
    </div>
  );
}

// Prototype tablist (arrow keys move between tabs). Lembretes and Conversas need services Pacote A does not have.
export function AccountTabs({ guest, onVerificationStarted }: { readonly guest: GuestMe; readonly onVerificationStarted: (verification: PhoneVerificationStart) => void }): ReactNode {
  const [selected, setSelected] = useState<TabId>('bookings');

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (next === undefined) return;
    setSelected(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label={t('account.tabs.label')}>
        {TABS.map((tab, index) => (
          <button
            key={tab.id} type="button" role="tab" id={`tab-${tab.id}`} aria-controls={`panel-${tab.id}`}
            aria-selected={selected === tab.id} tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)} onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <Icon name={tab.icon} /><span>{t(tab.labelKey)}</span>
          </button>
        ))}
      </div>
      <div key={selected} role="tabpanel" id={`panel-${selected}`} aria-labelledby={`tab-${selected}`} className="tab-panel">
        {selected === 'bookings' ? <AccountBookings /> : <ProfilePanel guest={guest} onVerificationStarted={onVerificationStarted} />}
      </div>
    </>
  );
}
