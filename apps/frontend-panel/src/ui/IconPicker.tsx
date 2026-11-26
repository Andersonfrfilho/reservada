// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { SpriteIcon } from '@/ui/SpriteIcon';
import { Tooltip } from '@/ui/Tooltip';
import { ICON_CHOICES } from '@/ui/iconCatalog';

import { usePopover } from './dateRange/usePopover';
import { PopoverPortal } from './popover/PopoverPortal';
import { useAnchoredPosition } from './popover/useAnchoredPosition';
import './iconPicker.css';

type IconPickerProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly describedBy?: string | undefined;
};

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function IconPicker({ id, label, value, onChange, describedBy }: IconPickerProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen, shouldMatchWidth: false });
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listId = `${id}-list`;
  const current = ICON_CHOICES.find((choice) => choice.name === value);
  const matches = useMemo(() => {
    const needle = normalize(query.trim());
    return ICON_CHOICES.filter((choice) => needle === '' || normalize(choice.label).includes(needle) || choice.name.includes(needle));
  }, [query]);

  useEffect(() => { if (popover.isOpen) searchRef.current?.focus(); }, [popover.isOpen]);

  function handleToggle(): void {
    if (!popover.isOpen) { setQuery(''); setActiveIndex(0); }
    popover.toggle();
  }

  function choose(name: string): void {
    onChange(name);
    popover.close();
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 };
    const step = steps[event.key];
    if (step !== undefined && matches.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => Math.min(Math.max(index + step, 0), matches.length - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = matches[activeIndex];
      if (target !== undefined) choose(target.name);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      popover.close();
      triggerRef.current?.focus();
    }
  }

  return (
    <div className="icon-picker" ref={rootRef}>
      <Tooltip text={current?.label ?? 'Sem ícone'}>
      <button type="button" className="icon-picker-trigger" id={id} ref={triggerRef} aria-haspopup="dialog" aria-expanded={popover.isOpen} aria-controls={listId}
        aria-describedby={describedBy} aria-label={`${label}: ${current?.label ?? 'nenhum'}`} onClick={handleToggle}>
        <span className="icon-picker-preview">{current ? <SpriteIcon name={current.name} /> : <span className="icon-picker-empty">–</span>}</span>
        <span className="icon-picker-name">{current?.label ?? 'Sem ícone'}</span>
        <Icon name="chevron-down" />
      </button>
      </Tooltip>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover icon-picker-popover" id={listId} role="dialog" aria-label={label} ref={panelRef} onKeyDown={handleKeyDown}>
            <input ref={searchRef} className="icon-picker-search" type="search" placeholder="Buscar ícone" aria-label="Buscar ícone" value={query}
              onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }} />
            <div className="icon-picker-grid" role="listbox" aria-label={label}>
              <button type="button" role="option" aria-selected={value === ''} className="icon-picker-cell is-none" onClick={() => choose('')}>
                <span className="icon-picker-empty">–</span><small>Nenhum</small>
              </button>
              {matches.map((choice, index) => (
                <button key={choice.name} type="button" role="option" aria-selected={choice.name === value} aria-label={choice.label} tabIndex={-1}
                  className={index === activeIndex ? 'icon-picker-cell is-active' : 'icon-picker-cell'} onClick={() => choose(choice.name)} onMouseMove={() => setActiveIndex(index)}>
                  <SpriteIcon name={choice.name} /><small>{choice.label}</small>
                </button>
              ))}
            </div>
            {matches.length === 0 ? <p className="icon-picker-none">Nenhum ícone com esse nome.</p> : null}
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
