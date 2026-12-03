// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ReservationStatus } from '@/api/types';
import { RESERVATION_STATUS_DESCRIPTION, RESERVATION_STATUS_LABEL, RESERVATION_STATUS_TONE } from '@/lib/labels';

import { Chip } from './Chip';
import { Tooltip } from './Tooltip';

type ReservationStatusChipProps = { readonly status: ReservationStatus; readonly isFocusable?: boolean };

// The status pill with its explanation as a tooltip; inside a button (the mobile card) it is hover-only, since a button cannot hold a focusable child.
export function ReservationStatusChip({ status, isFocusable = true }: ReservationStatusChipProps): ReactNode {
  return <Tooltip text={RESERVATION_STATUS_DESCRIPTION[status]} isWide isFocusable={isFocusable}><Chip tone={RESERVATION_STATUS_TONE[status]}>{RESERVATION_STATUS_LABEL[status]}</Chip></Tooltip>;
}
