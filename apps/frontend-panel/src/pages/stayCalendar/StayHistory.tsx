// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { StayHistoryEntry } from '@/api/stayRulesApi';

const KIND_TEXT = { seasons: 'Temporada', 'days-off': 'Folga', 'blocked-dates': 'Data bloqueada' } as const;
const CHANGE_TEXT: Readonly<Record<string, string>> = { created: 'criada', updated: 'alterada', removed: 'apagada' };
const FIELD_TEXT: Readonly<Record<string, string>> = {
  name: 'Nome', label: 'Nome', startsOn: 'Primeiro dia', endsOn: 'Último dia', packageIds: 'Pacotes', startWeekdays: 'Dias de entrada', endWeekday: 'Dia da saída',
  nights: 'Diárias fixas', minNights: 'Mínimo de diárias', notice: 'Aviso', campaignLine: 'Linha de campanha', isActive: 'Ativa', weekdays: 'Dias', blocks: 'Bloqueia', mode: 'Tipo', rule: 'Regra especial', pricing: 'Preços',
};
const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const VISIBLE_ENTRIES = 15;

function formatValue(params: { readonly field: string; readonly value: unknown }): string {
  const { field, value } = params;
  if (value === null || value === undefined || value === '') return '—';
  if (field === 'endWeekday' && typeof value === 'number') return WEEKDAY_SHORT[value] ?? '—';
  if ((field === 'startWeekdays' || field === 'weekdays') && Array.isArray(value)) return value.map((day) => WEEKDAY_SHORT[Number(day)] ?? '').join(', ') || 'qualquer dia';
  if (field === 'packageIds' && Array.isArray(value)) return value.length === 0 ? 'todos' : `${value.length} pacote(s)`;
  if (typeof value === 'boolean') return value ? 'sim' : 'não';
  if (typeof value === 'object') return 'alterada';
  return String(value);
}

function describeChanges(entry: StayHistoryEntry): string[] {
  const { before, after } = entry.metadata;
  if (!before || !after) return [];
  return Object.keys(FIELD_TEXT).filter((field) => field in after && JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null))
    .map((field) => `${FIELD_TEXT[field]}: ${formatValue({ field, value: before[field] })} → ${formatValue({ field, value: after[field] })}`);
}

function titleOf(entry: StayHistoryEntry): string {
  const item = entry.metadata.after ?? entry.metadata.before;
  const name = String(item?.['name'] ?? item?.['label'] ?? '');
  return `${KIND_TEXT[entry.metadata.kind] ?? 'Regra'} ${CHANGE_TEXT[entry.metadata.change] ?? entry.metadata.change}: ${name}`;
}

// Who changed which rule and what, before → after (panel, pack import = "Sistema").
export function StayHistory({ entries }: { readonly entries: readonly StayHistoryEntry[] }): ReactNode {
  return (
    <section className="card" aria-labelledby="stay-history-title">
      <h2 id="stay-history-title">Histórico</h2>
      {entries.length === 0 ? <p className="muted">Nenhuma alteração ainda.</p> : (
        <ul className="stay-history">
          {entries.slice(0, VISIBLE_ENTRIES).map((entry) => (
            <li key={entry.id}>
              <strong>{titleOf(entry)}</strong>
              <small className="muted">{new Date(entry.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })} · {entry.actorName ?? 'Sistema'}</small>
              {describeChanges(entry).map((line) => <span key={line}>{line}</span>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
