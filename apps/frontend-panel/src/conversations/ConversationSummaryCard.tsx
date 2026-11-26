// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { ConversationContextPanel, type ConversationSummary } from '@adatechnology/conversations-ui';

import { Modal } from '@/ui/Modal';
import { formatCents } from '@/lib/format';

import { orderLines, toSummaryEntries, type SummaryField } from './conversationSummary';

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

function OrderItemsList({ context }: { readonly context: Record<string, unknown> | undefined }): ReactNode {
  const lines = orderLines(context ?? {});
  const total = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  return (
    <ul className="summary-items">
      {lines.map((line) => (
        <li key={line.name}>
          <span>{line.quantity}x {line.name}</span>
          <strong>{formatCents(line.priceCents * line.quantity)}</strong>
        </li>
      ))}
      <li className="summary-items-total"><span>Total</span><strong>{formatCents(total)}</strong></li>
    </ul>
  );
}

export function ConversationSummaryCard({ conversation, context }: ConversationSummaryCardProps): ReactNode {
  const [selected, setSelected] = useState<SummaryField | undefined>(undefined);
  const entries = toSummaryEntries({ conversation, context, onSelect: setSelected });
  return (
    <>
      <ConversationContextPanel entries={entries} labels={SUMMARY_LABELS} defaultOpen />
      {selected ? (
        <Modal title={selected.label} onClose={() => setSelected(undefined)}>
          {selected.key === 'orderItems' ? <OrderItemsList context={context} /> : <p className="summary-full-text">{selected.value}</p>}
        </Modal>
      ) : null}
    </>
  );
}
