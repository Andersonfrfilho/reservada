// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import './listBar.css';

type FilterBarProps = {
  readonly searchId: string;
  readonly searchValue: string;
  readonly searchPlaceholder: string;
  readonly onSearchChange: (text: string) => void;
  readonly hasActiveFilters: boolean;
  readonly onClear: () => void;
  // Results of the current filter, always shown in the bar ("128 resultados"); undefined while the first answer is loading.
  readonly total?: number | undefined;
  // Structured filters (MultiSelectMenu, PeriodFilter), each already wrapped in a `.field`.
  readonly children?: ReactNode;
  // List actions (new, export), pinned to the right.
  readonly actions?: ReactNode;
  // For lists where free text means nothing (the tabs of a client's record).
  readonly isSearchHidden?: boolean;
};

// Listing toolbar: free-text search first and widest, then the structured filters, "Limpar filtros" only when something is applied, actions on the right.
export function FilterBar({ searchId, searchValue, searchPlaceholder, onSearchChange, hasActiveFilters, onClear, total, children, actions, isSearchHidden = false }: FilterBarProps): ReactNode {
  return (
    <div className="filters filter-bar" role="search">
      {isSearchHidden ? null : <div className="field filter-search">
        <label htmlFor={searchId}>Buscar</label>
        <div className="search-input"><Icon name="search" /><input id={searchId} type="search" placeholder={searchPlaceholder} value={searchValue} autoComplete="off" onChange={(event) => onSearchChange(event.target.value)} /></div>
      </div>}
      {children}
      {hasActiveFilters ? <button type="button" className="btn btn-secondary btn-small filter-clear" onClick={onClear}><Icon name="close" />Limpar filtros</button> : null}
      {total === undefined ? null : <span className="filter-total" role="status"><strong>{total}</strong> {total === 1 ? 'resultado' : 'resultados'}</span>}
      {actions ? <div className="filter-actions">{actions}</div> : null}
    </div>
  );
}

type FilterFieldProps = { readonly id: string; readonly label: string; readonly children: ReactNode };

export function FilterField({ id, label, children }: FilterFieldProps): ReactNode {
  return <div className="field"><label htmlFor={id}>{label}</label>{children}</div>;
}
