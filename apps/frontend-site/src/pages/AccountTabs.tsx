// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import type { GuestMe } from '../api/types';
import { DeletionRequestCard } from '../legal/DeletionRequestCard';
import { AccountBookings } from '../showcase/components/AccountBookings';
import { Icon } from '../showcase/components/Icon';

const TABS = [
  { id: 'bookings', label: 'Reservas', icon: 'calendar' },
  { id: 'profile', label: 'Perfil', icon: 'user' },
] as const;
type TabId = (typeof TABS)[number]['id'];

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
        <DeletionRequestCard />
      </div>
    </div>
  );
}

// Prototype tablist (arrow keys move between tabs). Lembretes and Conversas need services Pacote A does not have.
export function AccountTabs({ guest }: { readonly guest: GuestMe }): ReactNode {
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
      <div className="tabs" role="tablist" aria-label="Minha conta">
        {TABS.map((tab, index) => (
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
        {selected === 'bookings' ? <AccountBookings /> : <ProfilePanel guest={guest} />}
      </div>
    </>
  );
}
