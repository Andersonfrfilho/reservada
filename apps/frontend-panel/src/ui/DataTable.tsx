// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Fragment, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { SortDirection } from '@/hooks/useListQuery';
import { Icon } from '@/ui/Icon';

import './dataTable.css';

export type DataTableColumn<TRow> = {
  readonly id: string;
  readonly header: string;
  readonly isSortable?: boolean;
  readonly render: (row: TRow) => ReactNode;
};

type DataTableProps<TRow> = {
  readonly label: string;
  readonly columns: readonly DataTableColumn<TRow>[];
  readonly rows: readonly TRow[];
  readonly getRowId: (row: TRow) => string;
  readonly sortBy: string | undefined;
  readonly sortDirection: SortDirection | undefined;
  readonly onSortChange: (columnId: string) => void;
  // Omit both for a list with no batch action: the checkbox column then disappears.
  readonly selectedIds?: ReadonlySet<string>;
  readonly onSelectedIdsChange?: (ids: ReadonlySet<string>) => void;
  // Below the tablet breakpoint each row becomes a card.
  readonly renderCard: (row: TRow) => ReactNode;
  // Row detail revealed under the row when it is clicked.
  readonly renderDetail?: (row: TRow) => ReactNode;
  readonly onRowOpen?: (row: TRow) => void;
};

const NO_SELECTION: ReadonlySet<string> = new Set();

function ariaSort(isActive: boolean, direction: SortDirection | undefined): 'ascending' | 'descending' | 'none' {
  if (!isActive) return 'none';
  return direction === 'desc' ? 'descending' : 'ascending';
}

// The panel's one table: sortable headers (asc/desc/neutral), row checkboxes + select-all, zebra rows, optional expandable detail,
// horizontal scroll inside the wrapper only, and a card list on narrow screens.
export function DataTable<TRow>({ label, columns, rows, getRowId, sortBy, sortDirection, onSortChange, selectedIds: selectedIdsProp, onSelectedIdsChange = () => undefined, renderCard, renderDetail, onRowOpen }: DataTableProps<TRow>): ReactNode {
  const isSelectable = selectedIdsProp !== undefined;
  const selectedIds: ReadonlySet<string> = selectedIdsProp ?? NO_SELECTION;
  const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
  const pageIds = rows.map(getRowId);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const isAllSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const isClickable = renderDetail !== undefined || onRowOpen !== undefined;

  function handleToggleAll(): void {
    const next = new Set(selectedIds);
    for (const id of pageIds) {
      if (isAllSelected) next.delete(id);
      else next.add(id);
    }
    onSelectedIdsChange(next);
  }

  function handleToggleOne(id: string): void {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectedIdsChange(next);
  }

  function handleOpen(row: TRow, id: string): void {
    if (renderDetail !== undefined) setExpandedId((current) => (current === id ? undefined : id));
    onRowOpen?.(row);
  }

  function handleRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, row: TRow, id: string): void {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    handleOpen(row, id);
  }

  return (
    <>
      <div className="table-wrap data-table-wide">
        <table className="data data-table" aria-label={label}>
          <thead>
            <tr>
              {isSelectable ? <th className="select-cell"><input type="checkbox" aria-label="Selecionar todos desta página" checked={isAllSelected} ref={(box) => { if (box) box.indeterminate = selectedOnPage > 0 && !isAllSelected; }} onChange={handleToggleAll} /></th> : null}
              {columns.map((column) => (
                <th key={column.id} scope="col" aria-sort={column.isSortable ? ariaSort(sortBy === column.id, sortDirection) : undefined}>
                  {column.isSortable ? (
                    <button type="button" className={sortBy === column.id ? 'sort-header is-active' : 'sort-header'} onClick={() => onSortChange(column.id)}>
                      {column.header}
                      <span className="sort-indicator" aria-hidden="true">{sortBy === column.id ? <Icon name={sortDirection === 'desc' ? 'down' : 'up'} /> : <span className="sort-neutral">↕</span>}</span>
                    </button>
                  ) : column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const id = getRowId(row);
              const isExpanded = expandedId === id;
              return (
                <Fragment key={id}>
                  <tr className={`${isClickable ? 'is-clickable' : ''} ${selectedIds.has(id) ? 'is-selected' : ''}`} tabIndex={isClickable ? 0 : undefined} aria-expanded={renderDetail ? isExpanded : undefined}
                    onClick={isClickable ? () => handleOpen(row, id) : undefined} onKeyDown={isClickable ? (event) => handleRowKeyDown(event, row, id) : undefined}>
                    {isSelectable ? <td className="select-cell" onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label="Selecionar linha" checked={selectedIds.has(id)} onChange={() => handleToggleOne(id)} /></td> : null}
                    {columns.map((column) => <td key={column.id}>{column.render(row)}</td>)}
                  </tr>
                  {isExpanded && renderDetail ? <tr className="detail-row"><td colSpan={columns.length + (isSelectable ? 1 : 0)}>{renderDetail(row)}</td></tr> : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="data-table-cards">
        {rows.map((row) => {
          const id = getRowId(row);
          return (
            <div key={id} className={selectedIds.has(id) ? 'data-card is-selected' : 'data-card'}>
              {isSelectable ? <label className="data-card-select"><input type="checkbox" checked={selectedIds.has(id)} onChange={() => handleToggleOne(id)} /><span>Selecionar</span></label> : null}
              {renderCard(row)}
            </div>
          );
        })}
      </div>
    </>
  );
}
