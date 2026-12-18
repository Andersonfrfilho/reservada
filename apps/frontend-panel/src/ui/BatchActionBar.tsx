// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import './listBar.css';

type BatchActionBarProps = { readonly selectedCount: number; readonly onClearSelection: () => void; readonly children: ReactNode; readonly nouns?: { readonly one: string; readonly many: string } };

// Shown only while rows are selected; the batch buttons are the children.
export function BatchActionBar({ selectedCount, onClearSelection, children, nouns = { one: 'selecionado', many: 'selecionados' } }: BatchActionBarProps): ReactNode {
  if (selectedCount === 0) return null;
  return (
    <div className="batch-bar" role="region" aria-label="Ações em lote">
      <span role="status">{selectedCount === 1 ? `1 ${nouns.one}` : `${selectedCount} ${nouns.many}`}</span>
      <div className="batch-actions">
        {children}
        <button type="button" className="btn btn-secondary btn-small" onClick={onClearSelection}>Limpar seleção</button>
      </div>
    </div>
  );
}
