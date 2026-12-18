// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { GuestMe, PhoneVerificationStart } from '../api/types';
import { ChangeEmailSection } from '../components/account/ChangeEmailSection';
import { ChangePasswordSection } from '../components/account/ChangePasswordSection';
import { ChangePhoneSection } from '../components/account/ChangePhoneSection';
import { GoogleCalendarCard } from '../components/account/GoogleCalendarCard';
import { BillingProfileSection } from '../components/account/BillingProfileSection';
import { OffersConsentSection } from '../components/account/OffersConsentSection';
import { ProfilePhotoSection } from '../components/account/ProfilePhotoSection';
import { ProfileNameSection } from '../components/account/ProfileNameSection';
import { SavedCardsSection } from '../components/account/SavedCardsSection';
import { t } from '../i18n/messages';
import { isGoogleCardOffered } from '../lib/googleCalendarCard';
import { peekGoogleReturn } from '../lib/googleReturn';
import { DeletionRequestCard } from '../legal/DeletionRequestCard';
import { AccountBookings } from '../showcase/components/AccountBookings';
import { checkCommunityEligibility } from '../news/communityApi';
import { Icon } from '../showcase/components/Icon';

const BASE_TABS = [
  { id: 'bookings', labelKey: 'account.tabs.bookings', icon: 'calendar' },
  { id: 'profile', labelKey: 'account.tabs.profile', icon: 'user' },
] as const;
const STORIES_TAB = { id: 'stories', labelKey: 'account.tabs.stories', icon: 'edit' } as const;
const STORIES_QUERY_VALUE = 'historias';
type TabId = (typeof BASE_TABS)[number]['id'] | typeof STORIES_TAB.id;

const CommunityStoriesTab = lazy(() => import('../news/CommunityStoriesTab').then((module) => ({ default: module.CommunityStoriesTab })));

function ProfilePanel({ guest, onVerificationStarted }: { readonly guest: GuestMe; readonly onVerificationStarted: (verification: PhoneVerificationStart) => void }): ReactNode {
  return (
    <div className="profile-form">
      <div className="profile-column">
        <h3><Icon name="user" />{t('account.tabs.yourData')}</h3>
        {guest.cpfMasked !== null && <p className="stay-line"><Icon name="lock" />{t('account.tabs.cpfLine', { cpf: guest.cpfMasked })}</p>}
        <ProfilePhotoSection guest={guest} />
        <ProfileNameSection guest={guest} />
        <ChangeEmailSection guest={guest} />
        <ChangePhoneSection guest={guest} onVerificationStarted={onVerificationStarted} />
        <ChangePasswordSection />
        <SavedCardsSection />
        <BillingProfileSection />
        <OffersConsentSection guest={guest} />
        {isGoogleCardOffered(guest) && <GoogleCalendarCard isConnectedHint={guest.googleCalendarConnected === true} />}
        <DeletionRequestCard />
      </div>
    </div>
  );
}

// Prototype tablist (arrow keys move between tabs). Lembretes and Conversas need services Pacote A does not have.
export function AccountTabs({ guest, onVerificationStarted }: { readonly guest: GuestMe; readonly onVerificationStarted: (verification: PhoneVerificationStart) => void }): ReactNode {
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<TabId>(() => (peekGoogleReturn() === undefined ? 'bookings' : 'profile'));
  const [isEligibleToWrite, setIsEligibleToWrite] = useState(false);
  const wantsStories = searchParams.get('aba') === STORIES_QUERY_VALUE;
  const tabs = isEligibleToWrite ? [...BASE_TABS, STORIES_TAB] : BASE_TABS;

  useEffect(() => {
    let isCurrent = true;
    checkCommunityEligibility().then((isEligible) => {
      if (!isCurrent) return;
      setIsEligibleToWrite(isEligible);
      if (isEligible && wantsStories) setSelected('stories');
    }).catch(() => undefined);
    return () => { isCurrent = false; };
  }, [wantsStories]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (next === undefined) return;
    setSelected(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label={t('account.tabs.label')}>
        {tabs.map((tab, index) => (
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
        {selected === 'bookings' && <AccountBookings />}
        {selected === 'profile' && <ProfilePanel guest={guest} onVerificationStarted={onVerificationStarted} />}
        {selected === 'stories' && <Suspense fallback={<p className="empty-note" role="status">{t('account.tabs.storiesLoading')}</p>}><CommunityStoriesTab fullName={guest.name} /></Suspense>}
      </div>
    </>
  );
}
