// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { listAudit } from '@/api/reservationsApi';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { auditActionLabel } from '@/lib/labels';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { normalizeIsoDate } from '@/ui/dateRange/periodHelpers';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

export function AuditPage(): ReactNode {
  const { values, update } = useUrlFilters(['from', 'to', 'page']);
  const period = { from: normalizeIsoDate(values.from), to: normalizeIsoDate(values.to) };
  const page = Math.max(Number.parseInt(values.page, 10) || 1, 1);
  const list = useResource(() => listAudit(period, page), [period.from, period.to, page]);
  const rows = list.data?.data ?? [];
  return (
    <>
      <PageHeader title="Atividade" subtitle="Registro de quem fez o quê no painel." />
      <div className="filters">
        <PeriodFilter id="a-period" label="Período" period={period} onChange={(next) => update({ ...next, page: '' })} />
      </div>
      {list.isLoading && !list.data ? <LoadingState /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nada registrado neste período" hint="Mude as datas ou limpe o filtro." /> : null}
      {rows.length > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th></tr></thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actorName ?? 'Sistema'}</td>
                  <td>{auditActionLabel(entry.action)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={(next) => update({ page: next > 1 ? String(next) : '' })} /> : null}
    </>
  );
}
