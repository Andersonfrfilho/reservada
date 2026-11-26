// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { QuickRepliesWorkspace } from '@adatechnology/conversations-ui';
import '@adatechnology/conversations-ui/styles.css';

import { quickRepliesApi } from '@/conversations/quickRepliesApi';

import '@/styles/conversations.css';

// Ready-made texts the team calls with /shortcut in the conversation composer.
export function QuickRepliesTab(): ReactNode {
  return (
    <div className="reservada-quick-replies sdk-panel">
      <QuickRepliesWorkspace api={quickRepliesApi} />
    </div>
  );
}
