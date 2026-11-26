// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { EXPORT_FORMAT, EXPORT_SCOPE, downloadListExport, type ExportFormat, type ExportRequest, type ExportScope } from '@/api/exportApi';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { usePopover } from './dateRange/usePopover';
import { PopoverPortal } from './popover/PopoverPortal';
import { useAnchoredPosition } from './popover/useAnchoredPosition';
import './exportMenu.css';

type ExportMenuProps = {
  readonly area: string;
  // The filters, sort and page the list is showing now.
  readonly query: ExportRequest['query'];
  readonly total: number | undefined;
  readonly pageCount: number;
};

const FORMAT_OPTIONS: readonly { format: ExportFormat; label: string }[] = [
  { format: EXPORT_FORMAT.CSV, label: 'CSV' },
  { format: EXPORT_FORMAT.XLSX, label: 'Planilha Excel' },
];

// "Exportar": all results of the current filter (generated on the server) or only the page on screen, as CSV or Excel.
export function ExportMenu({ area, query, total, pageCount }: ExportMenuProps): ReactNode {
  const toast = useToast();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen, shouldMatchWidth: false });
  const [isBusy, setIsBusy] = useState(false);
  const isEmpty = total === undefined || total === 0;

  async function handleExport(scope: ExportScope, format: ExportFormat): Promise<void> {
    popover.close();
    setIsBusy(true);
    try {
      await downloadListExport({ area, format, scope, query });
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  const groups: readonly { scope: ExportScope; title: string }[] = [
    { scope: EXPORT_SCOPE.ALL, title: `Todos os resultados (${total ?? 0})` },
    { scope: EXPORT_SCOPE.PAGE, title: `Só esta página (${pageCount})` },
  ];

  return (
    <div className="export-menu" ref={rootRef}>
      <button type="button" className="btn btn-secondary" ref={triggerRef} aria-haspopup="menu" aria-expanded={popover.isOpen} aria-busy={isBusy} disabled={isEmpty || isBusy} onClick={popover.toggle}>
        <Icon name="download" />Exportar<Icon name="chevron-down" />
      </button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover export-menu-panel" ref={panelRef} role="menu" aria-label="Exportar listagem">
            {groups.map((group) => (
              <div key={group.scope} className="export-menu-group" role="group" aria-label={group.title}>
                <p className="export-menu-title">{group.title}</p>
                {FORMAT_OPTIONS.map((option) => (
                  <button key={option.format} type="button" role="menuitem" className="export-menu-item" onClick={() => void handleExport(group.scope, option.format)}>
                    <Icon name={option.format === EXPORT_FORMAT.CSV ? 'file' : 'sheet'} />{option.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
