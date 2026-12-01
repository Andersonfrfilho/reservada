// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { ConversationContextPanel, type ConversationSummary } from '@adatechnology/conversations-ui';

import { Modal } from '@/ui/Modal';
import { formatCents } from '@/lib/format';

import { orderLines, orderLinesTotal, toSummaryEntries, type SummaryField } from './conversationSummary';
import { usePaneScrollToEnd } from './usePaneScrollToEnd';

// On a notebook the summary starts folded into one line so the messages keep the height; a click opens it.
const TALL_SCREEN_QUERY = '(min-height: 821px)';
const isTallScreen = (): boolean => typeof window === 'undefined' || window.matchMedia(TALL_SCREEN_QUERY).matches;

const SUMMARY_LABELS = {
  title: 'Resumo coletado pelo robô',
  empty: 'O robô ainda não coletou dados',
  collapse: 'Recolher resumo',
  expand: 'Mostrar resumo',
  notCollected: 'Não informado',
} as const;

type ConversationSummaryCardProps = {
  readonly conversation: ConversationSummary;
  readonly context: Record<string, unknown> | undefined;
};

function OrderItemsList({ context }: { readonly context: Record<string, unknown> | undefined }): ReactNode {
  const lines = orderLines(context ?? {});
  const total = orderLinesTotal(lines);
  return (
    <ul className="summary-items">
      {lines.map((line) => (
        <li key={line.name}>
          <span>{line.quantity}x {line.name}</span>
          <strong>{line.isSoldWithDish === true ? 'Acompanhamento' : formatCents(line.priceCents * line.quantity)}</strong>
        </li>
      ))}
      <li className="summary-items-total"><span>Total</span><strong>{formatCents(total)}</strong></li>
    </ul>
  );
}

export function ConversationSummaryCard({ conversation, context }: ConversationSummaryCardProps): ReactNode {
  const [selected, setSelected] = useState<SummaryField | undefined>(undefined);
  const entries = toSummaryEntries({ conversation, context, onSelect: setSelected });
  const paneAnchor = usePaneScrollToEnd(conversation.id);
  return (
    <>
      <span ref={paneAnchor} hidden />
      <ConversationContextPanel className="reservada-summary" entries={entries} labels={SUMMARY_LABELS} defaultOpen={isTallScreen()} />
      {selected ? (
        <Modal title={selected.label} onClose={() => setSelected(undefined)}>
          {selected.key === 'orderItems' ? <OrderItemsList context={context} /> : <p className="summary-full-text">{selected.value}</p>}
        </Modal>
      ) : null}
    </>
  );
}
