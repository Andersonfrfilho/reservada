// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { PageHeader } from '@/ui/PageHeader';

import '@/styles/bot.css';

import { EmailsTab } from './bot/EmailsTab';
import { MessagesTab } from './bot/MessagesTab';

const TABS = [
  { id: 'messages', label: 'Envios' },
  { id: 'emails', label: 'Modelos de e-mail' },
] as const;

type TabId = (typeof TABS)[number]['id'];

// System e-mails and the history of what was sent, apart from what the robot says on WhatsApp.
export function NotificationsPage(): ReactNode {
  const [tab, setTab] = useState<TabId>('messages');
  return (
    <>
      <PageHeader title="Notificações" subtitle="O que o sistema enviou, se chegou ou falhou, e os modelos de e-mail." />
      <div className="tabs" role="tablist" aria-label="Seções de notificações">
        {TABS.map((entry) => (
          <button key={entry.id} type="button" role="tab" id={`tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls={`panel-${entry.id}`} className="tab" onClick={() => setTab(entry.id)}>{entry.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'messages' ? <MessagesTab /> : null}
        {tab === 'emails' ? <EmailsTab /> : null}
      </div>
    </>
  );
}
