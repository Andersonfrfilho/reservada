// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { parseIso } from '@/ui/dateRange/dateHelpers';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';
import { findHoliday } from '@/ui/dateRange/holidays';

import { createId, formatExceptionDate, type ExceptionDraft } from './businessHoursModel';
import { IntervalEditor } from './IntervalEditor';

type ExceptionRowProps = {
  readonly exception: ExceptionDraft;
  readonly problem: string | undefined;
  readonly onChange: (change: Partial<Omit<ExceptionDraft, 'id'>>) => void;
  readonly onRemove: () => void;
};

const KINDS = [{ value: 'closed', label: 'Fechado' }, { value: 'special', label: 'Horário especial' }] as const;

export function ExceptionRow({ exception, problem, onChange, onRemove }: ExceptionRowProps): ReactNode {
  const fieldId = `bh-exception-${exception.id}`;

  function handleDate(isoDate: string): void {
    const parsed = parseIso(isoDate);
    const holiday = parsed ? findHoliday(parsed) : undefined;
    onChange({ date: isoDate, ...(holiday && exception.label === '' ? { label: holiday } : {}) });
  }

  return (
    <li className={problem ? 'bh-exception has-problem' : 'bh-exception'}>
      <div className="bh-ex-date">
        <SingleDatePicker id={fieldId} value={exception.date} onChange={handleDate} isInvalid={Boolean(problem)} describedBy={problem ? `${fieldId}-problem` : undefined} placeholder="Escolha a data" />
      </div>
      <div className="bh-segment" role="group" aria-label={`Tipo da data ${exception.date ? formatExceptionDate(exception.date) : 'nova'}`}>
        {KINDS.map((kind) => (
          <button key={kind.value} type="button" className={exception.kind === kind.value ? 'is-active' : undefined} aria-pressed={exception.kind === kind.value}
            onClick={() => onChange({ kind: kind.value })}>{exception.kind === kind.value ? <Icon name="check" /> : null}{kind.label}</button>
        ))}
      </div>
      <input type="text" className="bh-input" maxLength={60} placeholder="Descrição (ex.: Natal)" aria-label="Descrição da data"
        value={exception.label} onChange={(event) => onChange({ label: event.target.value })} />
      <button type="button" className="btn btn-small bh-remove" aria-label={`Remover a data ${exception.date ? formatExceptionDate(exception.date) : 'nova'}`} onClick={onRemove}>
        <Icon name="trash" />Remover
      </button>
      {exception.kind === 'special' ? (
        <div className="bh-ex-times">
          <IntervalEditor intervals={exception.intervals} label={exception.date ? formatExceptionDate(exception.date) : "Data nova"} nextId={createId} onChange={(intervals) => onChange({ intervals })} />
        </div>
      ) : null}
      {problem ? <p className="bh-problem field-error" id={`${fieldId}-problem`} role="alert">{problem}</p> : null}
    </li>
  );
}
