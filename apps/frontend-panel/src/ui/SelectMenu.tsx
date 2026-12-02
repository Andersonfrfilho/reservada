// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { usePopover } from './dateRange/usePopover';
import { PopoverPortal } from './popover/PopoverPortal';
import { useAnchoredPosition } from './popover/useAnchoredPosition';
import './selectMenu.css';

export type SelectOption = { readonly id: string; readonly label: string; readonly group?: string; readonly description?: string; readonly isDisabled?: boolean };

type SelectMenuProps = {
  readonly id: string;
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
};

// The prototype's sort menu (button + listbox, docs/preview sort-menu.js) used as the form select, with group headings.
export function SelectMenu({ id, label, options, value, onChange }: SelectMenuProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen });
  const listId = `${id}-list`;
  const selectedIndex = Math.max(options.findIndex((option) => option.id === value), 0);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const current = options[selectedIndex];

  useEffect(() => {
    if (!popover.isOpen) return;
    listRef.current?.focus();
    listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [popover.isOpen, activeIndex]);

  function handleToggle(): void {
    if (!popover.isOpen) setActiveIndex(selectedIndex);
    popover.toggle();
  }

  function choose(index: number): void {
    const option = options[index];
    if (option?.isDisabled) return;
    if (option !== undefined) onChange(option.id);
    popover.close();
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!popover.isOpen) handleToggle();
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      setActiveIndex((index) => (index + step + options.length) % options.length);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setActiveIndex(event.key === 'Home' ? 0 : options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      popover.close();
      if (event.key === 'Escape') triggerRef.current?.focus();
    }
  }

  return (
    <div className="select-menu-root sort-menu select-menu" ref={rootRef}>
      <button type="button" className="sort-trigger" id={id} ref={triggerRef} aria-haspopup="listbox" aria-expanded={popover.isOpen} aria-controls={listId}
        aria-label={`${label}: ${current?.label ?? ''}`} onClick={handleToggle} onKeyDown={handleTriggerKeyDown}>
        <span><strong>{current?.label}</strong></span><Icon name="chevron-down" />
      </button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover select-popover" ref={panelRef}>
            <ul className="sort-list" id={listId} role="listbox" tabIndex={-1} aria-label={label} ref={listRef}
              aria-activedescendant={`${listId}-${activeIndex}`} onKeyDown={handleListKeyDown}>
              {options.map((option, index) => (
                <Fragment key={option.id}>
                  {option.group !== undefined && option.group !== options[index - 1]?.group && <li role="presentation" className="sort-group">{option.group}</li>}
                  <li role="option" id={`${listId}-${index}`} aria-selected={option.id === value} aria-disabled={option.isDisabled ? true : undefined} className={[index === activeIndex ? 'is-active' : '', option.isDisabled ? 'is-disabled' : ''].filter(Boolean).join(' ') || undefined}
                    onClick={() => choose(index)} onMouseMove={() => setActiveIndex(index)}>
                    <Icon name="check" />
                    <span className="select-option-text"><span>{option.label}</span>{option.description !== undefined && <small>{option.description}</small>}</span>
                  </li>
                </Fragment>
              ))}
            </ul>
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
