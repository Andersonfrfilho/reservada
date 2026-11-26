// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import type { DataTableColumn } from '@/ui/DataTable';
import { FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { useToast } from '@/ui/Toast';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';

import { openDocument, type RecordDocument } from '../customerRecordApi';
import { RecordList } from '../RecordList';

const CATEGORY_OPTIONS = [{ id: 'image', label: 'Imagens' }, { id: 'document', label: 'PDFs e documentos' }, { id: 'audio', label: 'Áudios' }, { id: 'video', label: 'Vídeos' }];
const BYTES_PER_KILOBYTE = 1024;

function describeType(mimeType: string): string {
  const match = CATEGORY_OPTIONS.find((option) => mimeType.startsWith(option.id === 'document' ? 'application/' : `${option.id}/`));
  return match?.label ?? 'Outro';
}

function describeSize(bytes: number): string {
  return bytes < BYTES_PER_KILOBYTE * BYTES_PER_KILOBYTE ? `${Math.max(Math.round(bytes / BYTES_PER_KILOBYTE), 1)} KB` : `${(bytes / (BYTES_PER_KILOBYTE * BYTES_PER_KILOBYTE)).toFixed(1)} MB`;
}

export function DocumentsTab({ customerId }: { readonly customerId: string }): ReactNode {
  const toast = useToast();
  const listQuery = useListQuery({ multiKeys: ['fileCategory'] as const, sortableColumns: ['linkedAt'] });

  function handleOpen(row: RecordDocument, disposition: 'inline' | 'attachment'): void {
    openDocument({ uploadId: row.id, disposition }).catch((caught: unknown) => toast.error(errorMessage(caught)));
  }

  const columns: readonly DataTableColumn<RecordDocument>[] = [
    { id: 'filename', header: 'Arquivo', render: (row) => <strong className="clients-email">{row.filename}</strong> },
    { id: 'type', header: 'Tipo', render: (row) => `${describeType(row.mimeType)} · ${describeSize(row.sizeBytes)}` },
    { id: 'linkedAt', header: 'Data', isSortable: true, render: (row) => formatDateTime(row.linkedAt) },
    { id: 'actions', header: 'Ações', render: (row) => (
      <span className="action-row">
        <button type="button" className="btn btn-secondary btn-small" onClick={(event) => { event.stopPropagation(); handleOpen(row, 'inline'); }}>Ver</button>
        <button type="button" className="btn btn-secondary btn-small" onClick={(event) => { event.stopPropagation(); handleOpen(row, 'attachment'); }}>Baixar</button>
      </span>
    ) },
  ];

  return (
    <RecordList customerId={customerId} tab="documents" label="Documentos do cliente" listQuery={listQuery} columns={columns}
      emptyTitle="Nenhum arquivo ainda" emptyHint="Fotos, PDFs e áudios que esta pessoa enviar pelo WhatsApp aparecem aqui."
      onRowOpen={(row) => handleOpen(row, 'inline')}
      renderCard={(row) => (
        <button type="button" className="clients-card" onClick={() => handleOpen(row, 'inline')}><strong>{row.filename}</strong><span>{describeType(row.mimeType)} · {formatDateTime(row.linkedAt)}</span></button>
      )}
      filters={(
        <>
          <FilterField id="f-record-category" label="Tipo"><MultiSelectMenu id="f-record-category" label="Tipo" values={listQuery.multi.fileCategory} onChange={(next) => listQuery.setMulti('fileCategory', next)} options={CATEGORY_OPTIONS} /></FilterField>
          <PeriodFilter id="f-record-doc-period" label="Período" period={listQuery.period} onChange={listQuery.setPeriod} />
        </>
      )} />
  );
}
