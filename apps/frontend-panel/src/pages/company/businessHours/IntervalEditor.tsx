// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { TimeInput } from '@/ui/TimeInput';

import { suggestNextInterval, type IntervalDraft } from './businessHoursModel';

type IntervalEditorProps = {
  readonly intervals: readonly IntervalDraft[];
  readonly label: string;
  readonly nextId: () => number;
  readonly onChange: (intervals: readonly IntervalDraft[]) => void;
};

// Several open periods of one day (e.g. 08:00–12:00 and 14:00–18:00); the last one cannot be removed, the day is closed instead.
export function IntervalEditor({ intervals, label, nextId, onChange }: IntervalEditorProps): ReactNode {
  const suggestion = suggestNextInterval(intervals);

  function patch(id: number, change: Partial<Pick<IntervalDraft, 'opensAt' | 'closesAt'>>): void {
    onChange(intervals.map((interval) => (interval.id === id ? { ...interval, ...change } : interval)));
  }

  return (
    <div className="bh-intervals">
      {intervals.map((interval, index) => {
        const name = `${label}, horário ${index + 1}`;
        return (
          <div key={interval.id} className="bh-interval">
            <TimeInput aria-label={`${name}: abre às`} value={interval.opensAt} onChange={(opensAt) => patch(interval.id, { opensAt })} />
            <span className="bh-to">às</span>
            <TimeInput aria-label={`${name}: fecha às`} value={interval.closesAt} onChange={(closesAt) => patch(interval.id, { closesAt })} />
            {intervals.length > 1 ? (
              <button type="button" className="btn btn-small bh-remove" aria-label={`Remover ${name}`} onClick={() => onChange(intervals.filter((other) => other.id !== interval.id))}>
                <Icon name="trash" />Remover
              </button>
            ) : null}
          </div>
        );
      })}
      {suggestion ? (
        <button type="button" className="btn btn-secondary btn-small bh-add" onClick={() => onChange([...intervals, { id: nextId(), ...suggestion }])}>
          <Icon name="plus" />Adicionar intervalo
        </button>
      ) : null}
    </div>
  );
}
