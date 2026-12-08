// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { usePopover } from '../hooks/usePopover';
import { PopoverPortal } from '../popover/PopoverPortal';
import { useAnchoredPosition } from '../popover/useAnchoredPosition';
import { Icon } from './Icon';

export type SelectOption = { readonly id: string; readonly label: string; readonly group?: string; readonly lead?: ReactNode };

type SelectMenuProps = {
  readonly id: string;
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  // Long lists (countries): a search box on top of the list, filtering without accents or case.
  readonly searchLabel?: string;
  readonly emptyLabel?: string;
};

const fold = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// The prototype's sort menu (button + listbox, docs/preview sort-menu.js) used as the form select, with group headings.
export function SelectMenu({ id, label, options: allOptions, value, onChange, searchLabel, emptyLabel }: SelectMenuProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen });
  const searchRef = useRef<HTMLInputElement>(null);
  const isSearchable = searchLabel !== undefined;
  const [query, setQuery] = useState('');
  const listId = `${id}-list`;
  const options = isSearchable && query !== '' ? allOptions.filter((option) => fold(option.label).includes(fold(query))) : allOptions;
  const selectedIndex = Math.max(allOptions.findIndex((option) => option.id === value), 0);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const current = allOptions[selectedIndex];

  useEffect(() => {
    if (!popover.isOpen) return;
    (isSearchable ? searchRef.current : listRef.current)?.focus({ preventScroll: true });
  }, [popover.isOpen, isSearchable]);
  useEffect(() => {
    if (popover.isOpen) listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [popover.isOpen, activeIndex, query]);

  function handleToggle(): void {
    if (!popover.isOpen) { setQuery(''); setActiveIndex(selectedIndex); }
    popover.toggle();
  }

  function choose(index: number): void {
    const option = options[index];
    if (option !== undefined) onChange(option.id);
    popover.close();
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!popover.isOpen) handleToggle();
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLElement>): void {
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const step = steps[event.key];
    if (options.length === 0 && event.key !== 'Escape' && event.key !== 'Tab') return;
    if (step !== undefined) {
      event.preventDefault();
      setActiveIndex((index) => (index + step + options.length) % options.length);
    } else if ((event.key === 'Home' || event.key === 'End') && !isSearchable) {
      event.preventDefault();
      setActiveIndex(event.key === 'Home' ? 0 : options.length - 1);
    } else if (event.key === 'Enter' || (event.key === ' ' && !isSearchable)) {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      popover.close();
      if (event.key === 'Escape') triggerRef.current?.focus();
    }
  }

  return (
    <div className="sort-menu select-menu" ref={rootRef}>
      <button type="button" className="sort-trigger" id={id} ref={triggerRef} aria-haspopup="listbox" aria-expanded={popover.isOpen} aria-controls={listId}
        aria-label={`${label}: ${current?.label ?? ''}`} onClick={handleToggle} onKeyDown={handleTriggerKeyDown}>
        <span className="select-current">{current?.lead}<strong>{current?.label}</strong></span><Icon name="chevron-down" />
      </button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover" ref={panelRef} onKeyDown={isSearchable ? handleListKeyDown : undefined}>
          {isSearchable ? (
            <input type="search" className="select-search" ref={searchRef} value={query} placeholder={searchLabel} aria-label={searchLabel} autoComplete="off"
              role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={options.length === 0 ? undefined : `${listId}-${activeIndex}`}
              onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }} />
          ) : null}
          {options.length === 0 ? <p className="select-empty" role="status">{emptyLabel}</p> : null}
          <ul className="sort-list" id={listId} role="listbox" tabIndex={-1} aria-label={label} ref={listRef} hidden={options.length === 0}
            aria-activedescendant={`${listId}-${activeIndex}`} onKeyDown={isSearchable ? undefined : handleListKeyDown}>
            {options.map((option, index) => (
              <Fragment key={option.id}>
                {option.group !== undefined && option.group !== options[index - 1]?.group && <li role="presentation" className="sort-group">{option.group}</li>}
                <li role="option" id={`${listId}-${index}`} aria-selected={option.id === value} className={index === activeIndex ? 'is-active' : undefined}
                  onClick={() => choose(index)} onMouseMove={() => setActiveIndex(index)}>
                  <Icon name="check" />{option.lead}<span>{option.label}</span>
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
