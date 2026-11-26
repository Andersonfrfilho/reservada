// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildStayIcs, type StayCalendarParams } from './stayCalendar';

export function downloadStayIcs(params: StayCalendarParams): void {
  const url = URL.createObjectURL(new Blob([buildStayIcs(params)], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${params.code}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
