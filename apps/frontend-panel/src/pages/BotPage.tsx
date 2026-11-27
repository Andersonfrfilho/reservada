// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { PageHeader } from '@/ui/PageHeader';

import '@/styles/bot.css';

import { FlowsTab } from './bot/FlowsTab';
import { TextsTab } from './bot/TextsTab';
import { FaqTab } from './bot/FaqTab';
import { WelcomeStickerTab } from './bot/WelcomeStickerTab';
import { EmailsTab } from './bot/EmailsTab';
import { MessagesTab } from './bot/MessagesTab';

const TABS = [
  { id: 'texts', label: 'Textos' },
  { id: 'flows', label: 'Fluxos' },
  { id: 'faq', label: 'Perguntas frequentes' },
  { id: 'sticker', label: 'Figurinha' },
  { id: 'emails', label: 'E-mails' },
  { id: 'messages', label: 'Envios' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function BotPage(): ReactNode {
  const [tab, setTab] = useState<TabId>('texts');
  return (
    <>
      <PageHeader title="Robô" subtitle="Tudo o que o robô diz no WhatsApp, os e-mails do sistema e o histórico de envios ficam aqui." />
      <div className="tabs" role="tablist" aria-label="Seções do robô">
        {TABS.map((entry) => (
          <button key={entry.id} type="button" role="tab" id={`tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls={`panel-${entry.id}`} className="tab" onClick={() => setTab(entry.id)}>{entry.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'texts' ? <TextsTab /> : null}
        {tab === 'flows' ? <FlowsTab /> : null}
        {tab === 'faq' ? <FaqTab /> : null}
        {tab === 'sticker' ? <WelcomeStickerTab /> : null}
        {tab === 'emails' ? <EmailsTab /> : null}
        {tab === 'messages' ? <MessagesTab /> : null}
      </div>
    </>
  );
}
