// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { ConversationContextPanel, type ConversationSummary } from '@adatechnology/conversations-ui';

import { toSummaryEntries } from './conversationSummary';

const SUMMARY_LABELS = {
  title: 'Resumo coletado pelo robô',
  empty: 'Ainda sem datas ou pessoas',
  collapse: 'Recolher resumo',
  expand: 'Mostrar resumo',
  notCollected: 'Ainda não informado',
} as const;

type ConversationSummaryCardProps = {
  readonly conversation: ConversationSummary;
  readonly context: Record<string, unknown> | undefined;
};

export function ConversationSummaryCard({ conversation, context }: ConversationSummaryCardProps): ReactNode {
  return <ConversationContextPanel entries={toSummaryEntries({ conversation, context })} labels={SUMMARY_LABELS} defaultOpen />;
}
