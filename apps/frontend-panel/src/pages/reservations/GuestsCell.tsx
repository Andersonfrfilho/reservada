// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Reservation } from '@/api/types';
import { describeCompanionsCount } from '@/lib/companions';
import { Icon } from '@/ui/Icon';
import { Tooltip } from '@/ui/Tooltip';

type GuestsCellProps = { row: Pick<Reservation, 'guests' | 'companionsCount'>; suffix?: string };

export function GuestsCell({ row, suffix = '' }: GuestsCellProps): ReactNode {
  return (
    <>
      {row.guests}{suffix}
      {row.companionsCount > 0 ? <Tooltip text={describeCompanionsCount(row.companionsCount)}><span className="companions-badge"><Icon name="users" />+{row.companionsCount}</span></Tooltip> : null}
    </>
  );
}
