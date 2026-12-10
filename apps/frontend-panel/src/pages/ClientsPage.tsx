// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CustomerSettingsPage, CustomersProvider } from '@adatechnology/customers-ui';

import { errorMessage } from '@/api/http';
import { useAuth } from '@/auth/AuthContext';
import { CustomerAvatar } from '@/customers/CustomerAvatar';
import { CustomerRecord } from '@/customers/CustomerRecord';
import { backfillCustomers, customersApi, searchCustomers, type CustomerRow } from '@/customers/customersApi';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useResource } from '@/hooks/useResource';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { BatchActionBar } from '@/ui/BatchActionBar';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { ExportMenu } from '@/ui/ExportMenu';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PaginationBar } from '@/ui/Pagination';
import { Field } from '@/ui/Field';
import { SdkSelectSkin } from '@/ui/SdkSelectSkin';
import { Modal } from '@/ui/Modal';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@adatechnology/conversations-ui/styles.css';
import '@/styles/clients.css';

const SEARCH_DELAY_MS = 250;
const SETTINGS_SEGMENT = 'campos';

function NewCustomerModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }): ReactNode {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isBusy, setIsBusy] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setIsBusy(true);
    setError(undefined);
    try {
      const created = await customersApi.createCustomer?.({
        name: name.trim(), ...(email.trim() ? { email: email.trim() } : {}), ...(phone.trim() ? { phones: [{ number: phone.trim(), isWhatsApp: true }] } : {}),
      });
      if (created) onCreated(created.id);
    } catch (caught) {
      setError(errorMessage(caught));
      setIsBusy(false);
    }
  }

  return (
    <Modal title="Novo cliente" onClose={onClose}>
      <form className="form-grid" onSubmit={(event) => void handleSubmit(event)}>
        <Field label="Nome">{(control) => <input {...control} value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} autoComplete="off" />}</Field>
        <Field label="WhatsApp" hint="Com DDD. O mesmo número nunca vira dois clientes.">{(control) => <input {...control} type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="(00) 90000-0000" autoComplete="off" />}</Field>
        <Field label="E-mail" error={error}>{(control) => <input {...control} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />}</Field>
        <div className="action-row"><button type="submit" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy}>Criar cliente</button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

const SORT_FIELD = { NAME: 'name', EMAIL: 'email', CREATED_AT: 'createdAt' } as const;
const HAS_OPTIONS = [
  { id: 'email', label: 'E-mail' },
  { id: 'reservations', label: 'Reservas' },
  { id: 'conversations', label: 'Conversas' },
];
const RESERVATION_OPTIONS = [
  { id: 'any', label: 'Com reserva' },
  { id: 'pending', label: 'Reserva pendente' },
  { id: 'upcoming', label: 'Confirmada (futura)' },
  { id: 'staying_now', label: 'Hospedado agora' },
  { id: 'stayed', label: 'Já se hospedou' },
  { id: 'none', label: 'Sem reserva' },
];
const CSV_HEADER = 'Nome;Telefone;E-mail';
const LIST_LABEL = 'Clientes';

function csvCell(value: string | null): string {
  return `"${(value ?? '').replace(/"/g, '""')}"`;
}

const COLUMNS: readonly DataTableColumn<CustomerRow>[] = [
  { id: SORT_FIELD.NAME, header: 'Cliente', isSortable: true, render: (row) => <Link to={`/clientes/${row.id}`} onClick={(event) => event.stopPropagation()}><span className="clients-name"><CustomerAvatar name={row.name ?? '?'} /><strong>{row.name ?? 'Sem nome'}</strong></span></Link> },
  { id: 'phone', header: 'Telefone', render: (row) => row.phone ?? <span className="muted">—</span> },
  { id: SORT_FIELD.EMAIL, header: 'E-mail', isSortable: true, render: (row) => <span className="clients-email">{row.email ?? <span className="muted">—</span>}</span> },
  { id: SORT_FIELD.CREATED_AT, header: 'Cadastro', isSortable: true, render: (row) => formatDateTime(row.createdAt) },
];

function CustomersList(): ReactNode {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const listQuery = useListQuery({ multiKeys: ['has', 'reservation'] as const, sortableColumns: [SORT_FIELD.NAME, SORT_FIELD.EMAIL, SORT_FIELD.CREATED_AT] });
  // The URL carries the search, but the server is asked only after the typing pauses.
  const [typed, setTyped] = useState(listQuery.search);
  const debouncedSearch = useDebouncedValue(typed.trim(), SEARCH_DELAY_MS);
  useEffect(() => { if (debouncedSearch !== listQuery.search) listQuery.setSearch(debouncedSearch); }, [debouncedSearch]);
  const [isCreating, setIsCreating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const canWrite = can('customers:write');
  const list = useResource(() => searchCustomers(listQuery.query), [JSON.stringify(listQuery.query)]);
  const rows = list.data?.data ?? [];

  function handleClear(): void {
    setTyped('');
    setSelectedIds(new Set());
    listQuery.clear();
  }

  function handleExport(): void {
    const chosen = rows.filter((row) => selectedIds.has(row.id));
    const lines = [CSV_HEADER, ...chosen.map((row) => [csvCell(row.name), csvCell(row.phone), csvCell(row.email)].join(';'))];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }));
    link.download = 'clientes.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function handleSync(): Promise<void> {
    setIsSyncing(true);
    try {
      const result = await backfillCustomers();
      toast.success(result.created > 0 ? `${result.created} cliente(s) novo(s) a partir de conversas, reservas e contas do site.` : 'Tudo já estava no cadastro.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSyncing(false);
    }
  }

  const actions = (
    <>
      <ExportMenu area="customers" query={listQuery.query} total={list.data?.pagination.total} pageCount={rows.length} />
      {can('staff:manage') ? <Link className="btn btn-secondary" to={`/clientes/${SETTINGS_SEGMENT}`}>Campos do cadastro</Link> : null}
      {canWrite ? <button type="button" className="btn btn-secondary" aria-busy={isSyncing} disabled={isSyncing} onClick={() => void handleSync()}>Reunir contatos</button> : null}
      {canWrite ? <button type="button" className="btn btn-primary" onClick={() => setIsCreating(true)}>Novo cliente</button> : null}
    </>
  );

  return (
    <>
      <PageHeader title="Clientes" subtitle="Quem já falou com você: hóspedes do site, contatos do WhatsApp e quem fez reserva. O mesmo telefone é sempre o mesmo cliente." />
      <FilterBar searchId="f-customer-search" searchValue={typed} searchPlaceholder="Nome, e-mail, telefone ou documento" onSearchChange={setTyped}
        hasActiveFilters={listQuery.hasActiveFilters || typed !== ''} onClear={handleClear} total={list.data?.pagination.total} actions={actions}>
        <FilterField id="f-customer-has" label="Possui">
          <MultiSelectMenu id="f-customer-has" label="Possui" values={listQuery.multi.has} onChange={(next) => listQuery.setMulti('has', next)} options={HAS_OPTIONS} />
        </FilterField>
        <FilterField id="f-customer-reservation" label="Reserva">
          <MultiSelectMenu id="f-customer-reservation" label="Reserva" values={listQuery.multi.reservation} onChange={(next) => listQuery.setMulti('reservation', next)} options={RESERVATION_OPTIONS} />
        </FilterField>
      </FilterBar>
      <BatchActionBar selectedCount={selectedIds.size} onClearSelection={() => setSelectedIds(new Set())}>
        <button type="button" className="btn btn-primary btn-small" onClick={handleExport}>Exportar CSV</button>
      </BatchActionBar>
      {list.isLoading && !list.data ? <LoadingState variant="rows" label="Carregando clientes…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum cliente encontrado" hint={listQuery.hasActiveFilters ? 'Confira o nome ou o número; só os dígitos do telefone contam.' : 'Os clientes aparecem quando alguém fala com você ou faz uma reserva.'} /> : null}
      {rows.length > 0 ? (
        <DataTable label={LIST_LABEL} columns={COLUMNS} rows={rows} getRowId={(row) => row.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds} onRowOpen={(row) => navigate(`/clientes/${row.id}`)}
          renderCard={(row) => (
            <Link to={`/clientes/${row.id}`} className="clients-card">
              <strong>{row.name ?? 'Sem nome'}</strong><span>{row.phone ?? 'Sem telefone'}</span><span className="muted">{row.email ?? 'Sem e-mail'}</span>
            </Link>
          )} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
      {isCreating ? <NewCustomerModal onClose={() => setIsCreating(false)} onCreated={(id) => navigate(`/clientes/${id}`)} /> : null}
    </>
  );
}

export function ClientsPage(): ReactNode {
  const { customerId } = useParams();
  const toast = useToast();
  return (
    <CustomersProvider api={customersApi}>
      {customerId === SETTINGS_SEGMENT ? (
        <>
          <PageHeader title="Campos do cadastro" subtitle="Quais documentos e campos extras a ficha do cliente guarda." actions={<Link className="btn btn-secondary" to="/clientes">Voltar à lista</Link>} />
          <div className="sdk-panel"><SdkSelectSkin><CustomerSettingsPage onSaved={() => toast.success('Campos salvos.')} /></SdkSelectSkin></div>
        </>
      ) : customerId ? <CustomerRecord customerId={customerId} /> : <CustomersList />}
    </CustomersProvider>
  );
}
