// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Reservation } from '@/api/types';
import { describeCompanionsCount } from '@/lib/companions';
import { describePartyDraft, partyFromReservation } from '@/lib/party';
import { Icon } from '@/ui/Icon';
import { Tooltip } from '@/ui/Tooltip';

type GuestsCellProps = { row: Pick<Reservation, 'guests' | 'adults' | 'children' | 'childrenAges' | 'companionsCount'>; suffix?: string };

// Total first, then who they are when there are children ("2 adultos · 1 criança (6 anos)"), then how many companions are already named.
export function GuestsCell({ row, suffix = '' }: GuestsCellProps): ReactNode {
  return (
    <>
      <strong>{row.guests}{suffix}</strong>
      {row.children > 0 ? <small className="guests-party">{describePartyDraft(partyFromReservation(row))}</small> : null}
      {row.companionsCount > 0 ? <Tooltip text={describeCompanionsCount(row.companionsCount)}><span className="companions-badge"><Icon name="users" />+{row.companionsCount}</span></Tooltip> : null}
    </>
  );
}
