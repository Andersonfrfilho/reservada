// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { usePopover } from '@/ui/dateRange/usePopover';

import type { CopyScope } from './useBusinessHoursForm';

type CopyDayMenuProps = { readonly label: string; readonly onCopy: (scope: CopyScope) => void };

export function CopyDayMenu({ label, onCopy }: CopyDayMenuProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef);

  function handlePick(scope: CopyScope): void {
    onCopy(scope);
    popover.close();
  }

  return (
    <div className="bh-copy" ref={rootRef}>
      <button type="button" className="btn btn-secondary btn-small" aria-haspopup="menu" aria-expanded={popover.isOpen} aria-label={`Copiar horário de ${label} para outros dias`} onClick={popover.toggle}>
        <Icon name="copy" />Copiar para…
      </button>
      {popover.isOpen ? (
        <div className="bh-copy-menu" role="menu" aria-label={`Copiar ${label}`}>
          <button type="button" role="menuitem" onClick={() => handlePick('all')}>Todos os dias</button>
          <button type="button" role="menuitem" onClick={() => handlePick('business-days')}>Dias úteis (seg a sex)</button>
        </div>
      ) : null}
    </div>
  );
}
