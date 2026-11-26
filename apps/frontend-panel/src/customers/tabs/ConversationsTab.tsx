// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import type { DataTableColumn } from '@/ui/DataTable';
import { FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';

import type { RecordConversation } from '../customerRecordApi';
import { RecordList } from '../RecordList';

const MODE_OPTIONS = [{ id: 'bot', label: 'Robô' }, { id: 'human', label: 'Com a equipe' }];

function ModeChip({ mode }: { readonly mode: string }): ReactNode {
  return <Chip tone={mode === 'human' ? 'teal' : 'gray'}>{mode === 'human' ? 'Com a equipe' : 'Robô'}</Chip>;
}

const COLUMNS: readonly DataTableColumn<RecordConversation>[] = [
  { id: 'lastActivity', header: 'Última mensagem', isSortable: true, render: (row) => formatDateTime(row.lastActivity) },
  { id: 'mode', header: 'Atendimento', render: (row) => <ModeChip mode={row.mode} /> },
  { id: 'open', header: 'Conversa', render: (row) => <Link to={`/conversas/${row.id}`} onClick={(event) => event.stopPropagation()}>Abrir conversa</Link> },
];

export function ConversationsTab({ customerId }: { readonly customerId: string }): ReactNode {
  const navigate = useNavigate();
  const listQuery = useListQuery({ multiKeys: ['mode'] as const, sortableColumns: ['lastActivity'] });
  return (
    <RecordList customerId={customerId} tab="conversations" label="Conversas do cliente" listQuery={listQuery} columns={COLUMNS}
      emptyTitle="Nenhuma conversa neste telefone" emptyHint="As conversas do WhatsApp desta pessoa aparecem aqui."
      onRowOpen={(row) => navigate(`/conversas/${row.id}`)}
      renderCard={(row) => (
        <Link to={`/conversas/${row.id}`} className="clients-card"><strong>{formatDateTime(row.lastActivity)}</strong><ModeChip mode={row.mode} /></Link>
      )}
      filters={(
        <FilterField id="f-record-mode" label="Atendimento"><MultiSelectMenu id="f-record-mode" label="Atendimento" values={listQuery.multi.mode} onChange={(next) => listQuery.setMulti('mode', next)} options={MODE_OPTIONS} /></FilterField>
      )} />
  );
}
