// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listAudit } from '@/api/reservationsApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { auditActionLabel } from '@/lib/labels';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

export function AuditPage(): ReactNode {
  const [page, setPage] = useState(1);
  const list = useResource(() => listAudit(page), [page]);
  const rows = list.data?.data ?? [];
  return (
    <>
      <PageHeader title="Atividade" subtitle="Registro de quem fez o quê no painel." />
      {list.isLoading && !list.data ? <LoadingState /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nada registrado ainda" /> : null}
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
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={setPage} /> : null}
    </>
  );
}
