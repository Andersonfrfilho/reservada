// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { PageHeader } from '@/ui/PageHeader';

import '@/styles/bot.css';

import { FlowsTab } from './bot/FlowsTab';
import { TextsTab } from './bot/TextsTab';
import { FaqTab } from './bot/FaqTab';
import { QuickRepliesTab } from './bot/QuickRepliesTab';

const TABS = [
  { id: 'texts', label: 'Textos' },
  { id: 'flows', label: 'Fluxos' },
  { id: 'faq', label: 'Perguntas frequentes' },
  { id: 'quick-replies', label: 'Respostas rápidas' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function BotPage(): ReactNode {
  const [tab, setTab] = useState<TabId>('texts');
  return (
    <>
      <PageHeader title="Robô" subtitle="Tudo o que o robô diz e oferece no WhatsApp é editado aqui." />
      <div className="tabs" role="tablist" aria-label="Seções do robô">
        {TABS.map((entry) => (
          <button key={entry.id} type="button" role="tab" id={`tab-${entry.id}`} aria-selected={tab === entry.id} aria-controls={`panel-${entry.id}`} className="tab" onClick={() => setTab(entry.id)}>{entry.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'texts' ? <TextsTab /> : null}
        {tab === 'flows' ? <FlowsTab /> : null}
        {tab === 'faq' ? <FaqTab /> : null}
        {tab === 'quick-replies' ? <QuickRepliesTab /> : null}
      </div>
    </>
  );
}
