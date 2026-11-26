// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Chip } from '@/ui/Chip';
import { Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';

import { createId, type DayDraft, type IntervalDraft } from './businessHoursModel';
import { CopyDayMenu } from './CopyDayMenu';
import { IntervalEditor } from './IntervalEditor';
import type { CopyScope } from './useBusinessHoursForm';

type WeekdayRowProps = {
  readonly label: string;
  readonly day: DayDraft;
  readonly problem: string | undefined;
  readonly onToggle: (isOpen: boolean) => void;
  readonly onIntervals: (intervals: readonly IntervalDraft[]) => void;
  readonly onCopy: (scope: CopyScope) => void;
};

export function WeekdayRow({ label, day, problem, onToggle, onIntervals, onCopy }: WeekdayRowProps): ReactNode {
  return (
    <div className={problem ? 'bh-row has-problem' : 'bh-row'}>
      <div className="bh-day"><Toggle label={label} isChecked={day.isOpen} onChange={onToggle} /></div>
      <div className="bh-times">
        {day.isOpen
          ? <IntervalEditor intervals={day.intervals} label={label} nextId={createId} onChange={onIntervals} />
          : <Chip tone="gray"><Icon name="close" />Fechado</Chip>}
      </div>
      <div className="bh-actions">{day.isOpen ? <CopyDayMenu label={label} onCopy={onCopy} /> : null}</div>
      {problem ? <p className="bh-problem field-error" role="alert">{label}: {problem}</p> : null}
    </div>
  );
}
