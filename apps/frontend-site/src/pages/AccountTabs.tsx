// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { GuestMe } from '../api/types';
import { AccountBookings } from '../showcase/components/AccountBookings';
import { checkCommunityEligibility } from '../news/communityApi';
import { Icon } from '../showcase/components/Icon';

const BASE_TABS = [
  { id: 'bookings', label: 'Reservas', icon: 'calendar' },
  { id: 'profile', label: 'Perfil', icon: 'user' },
] as const;
const STORIES_TAB = { id: 'stories', label: 'Minhas histórias', icon: 'edit' } as const;
const STORIES_QUERY_VALUE = 'historias';
type TabId = (typeof BASE_TABS)[number]['id'] | typeof STORIES_TAB.id;

const CommunityStoriesTab = lazy(() => import('../news/CommunityStoriesTab').then((module) => ({ default: module.CommunityStoriesTab })));

function ProfilePanel({ guest }: { readonly guest: GuestMe }): ReactNode {
  return (
    <div className="profile-form">
      <div className="profile-column">
        <h3><Icon name="user" />Seus dados</h3>
        <p className="stay-line"><Icon name="user" />{guest.name}</p>
        <p className="stay-line"><Icon name="phone" />{guest.phone}</p>
        {guest.cpfMasked !== null && <p className="stay-line"><Icon name="lock" />CPF {guest.cpfMasked}</p>}
        {guest.email !== null && <p className="stay-line"><Icon name="mail" />{guest.email}</p>}
        <p className="empty-note"><Icon name="lock" />Para alterar seus dados, fale com a gente pelo WhatsApp.</p>
      </div>
    </div>
  );
}

// Prototype tablist (arrow keys move between tabs). Lembretes and Conversas need services Pacote A does not have.
export function AccountTabs({ guest }: { readonly guest: GuestMe }): ReactNode {
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<TabId>('bookings');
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
      <div className="tabs" role="tablist" aria-label="Minha conta">
        {tabs.map((tab, index) => (
          <button
            key={tab.id} type="button" role="tab" id={`tab-${tab.id}`} aria-controls={`panel-${tab.id}`}
            aria-selected={selected === tab.id} tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)} onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <Icon name={tab.icon} /><span>{tab.label}</span>
          </button>
        ))}
      </div>
      <div key={selected} role="tabpanel" id={`panel-${selected}`} aria-labelledby={`tab-${selected}`} className="tab-panel">
        {selected === 'bookings' && <AccountBookings />}
        {selected === 'profile' && <ProfilePanel guest={guest} />}
        {selected === 'stories' && <Suspense fallback={<p className="empty-note" role="status">Carregando…</p>}><CommunityStoriesTab fullName={guest.name} /></Suspense>}
      </div>
    </>
  );
}
