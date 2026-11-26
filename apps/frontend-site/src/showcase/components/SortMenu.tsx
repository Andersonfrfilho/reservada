// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { usePopover } from '../hooks/usePopover';
import { Icon } from './Icon';

export type SortOption = { readonly id: string; readonly label: string };

type SortMenuProps = { readonly label: string; readonly options: readonly SortOption[]; readonly value: string; readonly onChange: (value: string) => void };

const LIST_ID = 'sortList';

// docs/preview/assets sort menu: trigger "Ordenar: <valor>" and a listbox with a check on the chosen option.
export function SortMenu({ label, options, value, onChange }: SortMenuProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const popover = usePopover(rootRef);
  const [activeIndex, setActiveIndex] = useState(() => Math.max(options.findIndex((option) => option.id === value), 0));
  const current = options.find((option) => option.id === value) ?? options[0];

  useEffect(() => {
    if (popover.isOpen) listRef.current?.focus();
  }, [popover.isOpen]);

  function choose(optionId: string): void {
    onChange(optionId);
    popover.close();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    }
    const active = options[activeIndex];
    if ((event.key === 'Enter' || event.key === ' ') && active !== undefined) {
      event.preventDefault();
      choose(active.id);
    }
  }

  return (
    <div className="sort-menu" ref={rootRef}>
      <button type="button" className="sort-trigger" aria-haspopup="listbox" aria-expanded={popover.isOpen} aria-controls={LIST_ID} onClick={popover.toggle}>
        <Icon name="refresh" /><span>{label}: <strong>{current?.label}</strong></span><Icon name="chevron-down" />
      </button>
      <ul className="sort-list" id={LIST_ID} role="listbox" tabIndex={-1} aria-label={label} hidden={!popover.isOpen} ref={listRef}
        aria-activedescendant={`${LIST_ID}-${activeIndex}`} onKeyDown={handleKeyDown}>
        {options.map((option, index) => (
          <li key={option.id} role="option" id={`${LIST_ID}-${index}`} aria-selected={option.id === value}
            className={index === activeIndex ? 'is-active' : undefined} onClick={() => choose(option.id)}>
            <Icon name="check" /><span>{option.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
