// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

import { diffInDays, today } from '../stayDates';

export type DateRange = { readonly checkIn: Date | undefined; readonly checkOut: Date | undefined };
export type RangeEdge = 'in' | 'out';

type DateRangeControls = {
  readonly viewMonth: Date;
  readonly edge: RangeEdge;
  readonly setEdge: (edge: RangeEdge) => void;
  readonly moveMonth: (delta: number) => void;
  readonly pick: (date: Date) => DateRange;
  readonly canGoBack: boolean;
};

function monthStartOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function useDateRange(range: DateRange): DateRangeControls {
  const [viewMonth, setViewMonth] = useState(() => monthStartOf(range.checkIn ?? today()));
  const [edge, setEdge] = useState<RangeEdge>('in');

  function pick(date: Date): DateRange {
    const { checkIn } = range;
    if (edge === 'in' || checkIn === undefined || diffInDays(checkIn, date) <= 0) {
      setEdge('out');
      return { checkIn: date, checkOut: undefined };
    }
    setEdge('in');
    return { checkIn, checkOut: date };
  }

  return {
    viewMonth, edge, setEdge, pick,
    moveMonth: (delta) => setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1)),
    canGoBack: viewMonth > monthStartOf(today()),
  };
}
