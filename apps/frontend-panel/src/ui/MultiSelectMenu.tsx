// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import type { SelectOption } from '@/ui/SelectMenu';

import { usePopover } from './dateRange/usePopover';
import { PopoverPortal } from './popover/PopoverPortal';
import { useAnchoredPosition } from './popover/useAnchoredPosition';
import './selectMenu.css';
import './multiSelectMenu.css';

type MultiSelectMenuProps = {
  readonly id: string;
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly values: readonly string[];
  readonly onChange: (values: string[]) => void;
  // What the trigger says with nothing ticked; filters mean "Todos", a list of choices may mean "Nenhuma".
  readonly emptyLabel?: string;
};

// Same trigger as SelectMenu, but the list stays open and each option is a checkbox: filters with several values.
export function MultiSelectMenu({ id, label, options, values, onChange, emptyLabel = 'Todos' }: MultiSelectMenuProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen });
  const summary = values.length === 0 ? emptyLabel : values.length === 1 ? (options.find((option) => option.id === values[0])?.label ?? '1 selecionado') : `${values.length} selecionados`;

  useEffect(() => {
    if (popover.isOpen) panelRef.current?.querySelector('input')?.focus();
  }, [popover.isOpen]);

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    popover.close();
    triggerRef.current?.focus();
  }

  function handleToggleOption(optionId: string): void {
    onChange(values.includes(optionId) ? values.filter((value) => value !== optionId) : [...values, optionId]);
  }

  return (
    <div className="select-menu-root multi-select" ref={rootRef}>
      <button type="button" className="sort-trigger" id={id} ref={triggerRef} aria-haspopup="true" aria-expanded={popover.isOpen} aria-controls={`${id}-list`} aria-label={`${label}: ${summary}`} onClick={popover.toggle}>
        <span><strong>{summary}</strong></span><Icon name="chevron-down" />
      </button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef} hostClassName="multi-select">
          <div className="anchored-popover select-popover" ref={panelRef} onKeyDown={handlePanelKeyDown}>
            <div className="sort-list multi-select-list" id={`${id}-list`} role="group" aria-label={label}>
              {options.map((option) => (
                <label key={option.id} className="multi-select-option">
                  <input type="checkbox" checked={values.includes(option.id)} onChange={() => handleToggleOption(option.id)} />
                  <span className="multi-select-box" aria-hidden="true"><Icon name="check" /></span>
                  <span>{option.label}</span>
                </label>
              ))}
              {values.length > 0 ? <button type="button" className="multi-select-clear" onClick={() => onChange([])}>Limpar seleção</button> : null}
            </div>
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
