// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import './groupedNav.css';

export type GroupedNavItem = { readonly id: string; readonly label: string; readonly to: string; readonly icon: ReactNode; readonly keywords?: string; readonly badge?: number };
export type GroupedNavGroup = { readonly id: string; readonly label: string; readonly items: readonly GroupedNavItem[] };
export type GroupedNavLabels = {
  readonly navigation: string;
  readonly search: string;
  readonly searchPlaceholder: string;
  readonly noResults: string;
  readonly expandGroup: string;
  readonly collapseGroup: string;
  readonly chevron: ReactNode;
  readonly searchIcon: ReactNode;
};

type GroupedNavProps = {
  readonly groups: readonly GroupedNavGroup[];
  readonly currentPath: string;
  readonly onNavigate: (to: string) => void;
  readonly storageKey: string;
  readonly labels: GroupedNavLabels;
  readonly isShortcutEnabled?: boolean;
  readonly searchRef?: React.RefObject<HTMLInputElement | null>;
};

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function readCollapsed(storageKey: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function writeCollapsed(storageKey: string, collapsed: readonly string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(collapsed));
  } catch {
    // Storage can be blocked; the menu still works for this visit.
  }
}

function isActive(params: { readonly currentPath: string; readonly to: string }): boolean {
  return params.currentPath === params.to || params.currentPath.startsWith(`${params.to}/`);
}

// Self-contained: grouped, collapsible, searchable menu. Props only, no app imports (to be moved to a shared ui-kit).
export function GroupedNav({ groups, currentPath, onNavigate, storageKey, labels, isShortcutEnabled = true, searchRef }: GroupedNavProps): ReactNode {
  const ownInputRef = useRef<HTMLInputElement>(null);
  const inputRef = searchRef ?? ownInputRef;
  const baseId = useId();
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<readonly string[]>(() => readCollapsed(storageKey));
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const term = normalize(query);
  const isSearching = term !== '';

  const visibleGroups = useMemo(() => groups
    .map((group) => ({ ...group, items: isSearching ? group.items.filter((item) => normalize(`${item.label} ${item.keywords ?? ''} ${group.label}`).includes(term)) : group.items }))
    .filter((group) => group.items.length > 0), [groups, isSearching, term]);
  const currentGroupId = groups.find((group) => group.items.some((item) => isActive({ currentPath, to: item.to })))?.id;
  const isOpen = (groupId: string): boolean => isSearching || !collapsed.includes(groupId);
  const navigable = visibleGroups.filter((group) => isOpen(group.id)).flatMap((group) => group.items);

  useEffect(() => {
    if (currentGroupId !== undefined) setCollapsed((current) => (current.includes(currentGroupId) ? current.filter((id) => id !== currentGroupId) : current));
  }, [currentGroupId, currentPath]);

  useEffect(() => {
    if (!isShortcutEnabled) return undefined;
    function handleShortcut(event: globalThis.KeyboardEvent): void {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      const input = inputRef.current;
      if (input === null || input.offsetParent === null) return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [inputRef, isShortcutEnabled]);

  function toggleGroup(groupId: string): void {
    const next = collapsed.includes(groupId) ? collapsed.filter((id) => id !== groupId) : [...collapsed, groupId];
    setCollapsed(next);
    writeCollapsed(storageKey, next);
  }

  function handleQueryChange(value: string): void {
    setQuery(value);
    setActiveId(undefined);
  }

  function move(step: number): void {
    if (navigable.length === 0) return;
    const index = navigable.findIndex((item) => item.id === activeId);
    const next = index === -1 ? (step > 0 ? 0 : navigable.length - 1) : (index + step + navigable.length) % navigable.length;
    setActiveId(navigable[next]?.id);
  }

  function open(item: GroupedNavItem | undefined): void {
    if (item === undefined) return;
    setQuery('');
    setActiveId(undefined);
    onNavigate(item.to);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      open(navigable.find((item) => item.id === activeId) ?? navigable[0]);
    } else if (event.key === 'Escape' && query !== '') {
      event.preventDefault();
      handleQueryChange('');
    }
  }

  const effectiveActiveId = activeId ?? (isSearching ? navigable[0]?.id : undefined);
  const optionId = (itemId: string): string => `${baseId}-${itemId}`;
  return (
    <nav className="grouped-nav" aria-label={labels.navigation}>
      <div className="grouped-nav-search">
        {labels.searchIcon}
        <input ref={inputRef} type="search" role="combobox" aria-expanded={isSearching} aria-controls={`${baseId}-list`} aria-autocomplete="list" aria-label={labels.search}
          aria-activedescendant={effectiveActiveId === undefined ? undefined : optionId(effectiveActiveId)} placeholder={labels.searchPlaceholder} autoComplete="off" value={query}
          onChange={(event) => handleQueryChange(event.target.value)} onKeyDown={handleKeyDown} />
      </div>
      <div className="grouped-nav-list" id={`${baseId}-list`}>
        {visibleGroups.map((group) => (
          <section key={group.id} className="grouped-nav-group">
            <button type="button" className="grouped-nav-heading" aria-expanded={isOpen(group.id)} aria-label={`${group.label}: ${isOpen(group.id) ? labels.collapseGroup : labels.expandGroup}`}
              disabled={isSearching} onClick={() => toggleGroup(group.id)}>
              <span>{group.label}</span><span className="grouped-nav-chevron" aria-hidden="true">{labels.chevron}</span>
            </button>
            {isOpen(group.id) ? group.items.map((item) => (
              <a key={item.id} id={optionId(item.id)} href={item.to} className={item.id === effectiveActiveId ? 'grouped-nav-item is-highlighted' : 'grouped-nav-item'}
                aria-current={isActive({ currentPath, to: item.to }) ? 'page' : undefined}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  open(item);
                }}>
                {item.icon}<span>{item.label}</span>
                {item.badge ? <span className="grouped-nav-badge" role="status" aria-label={`${item.badge} pendentes`}>{item.badge}</span> : null}
              </a>
            )) : null}
          </section>
        ))}
        {visibleGroups.length === 0 ? <p className="grouped-nav-empty" role="status">{labels.noResults}</p> : null}
      </div>
    </nav>
  );
}
