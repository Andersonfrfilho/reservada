// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = V.escapeHtml;
  const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const STATUS_ICONS = { confirmed: 'check', pending: 'clock', blocked: 'lock', event: 'party' };
  const ACTIVE_STATUSES = new Set(['confirmed', 'pending', 'event']);

  function isWeekend(date) {
    return date.getDay() === 0 || date.getDay() === 6;
  }

  function dayClasses(date, base) {
    const classes = [base];
    if (isWeekend(date)) classes.push('is-weekend');
    if (V.findHoliday(date)) classes.push('is-holiday');
    if (V.diffInDays(date, V.today) === 0) classes.push('is-today');
    return classes.join(' ');
  }

  function dayColumn(day) {
    return `${day * 2} / span 2`;
  }

  function barColumn(booking) {
    const fullEnd = (booking.start.getDate() + booking.nights) * 2 + 1;
    const end = Math.min(V.month.days * 2 + 2, fullEnd);
    return { value: `${booking.start.getDate() * 2 + 1} / ${end}`, isClipped: end < fullEnd };
  }

  function busyUnitsOn(date) {
    return V.units.filter((unit) => V.isNightBusy(unit.id, date)).length;
  }

  function buildTodaySummary() {
    const iso = V.toISO(V.today);
    const active = V.bookings.filter((booking) => ACTIVE_STATUSES.has(booking.status));
    const arrivals = active.filter((booking) => booking.startISO === iso).length;
    const departures = active.filter((booking) => booking.endISO === iso).length;
    const pending = V.bookings.filter((booking) => booking.status === 'pending').length;
    const items = [
      ['log-in', 'Entradas hoje', arrivals],
      ['log-out', 'Saídas hoje', departures],
      ['bed', 'Ocupadas hoje', `${busyUnitsOn(V.today)}/${V.units.length}`],
      ['clock', 'Aguardando pagamento', pending]
    ];
    return `<ul class="ag-summary">${items.map(([icon, label, value]) => `<li><span class="ag-summary-icon">${V.icon(icon)}</span><span><small>${label}</small><strong>${value}</strong></span></li>`).join('')}</ul>`;
  }

  function buildLegend() {
    const items = [['is-confirmed', 'check', 'Confirmada'], ['is-pending', 'clock', 'Aguardando pagamento'], ['is-blocked', 'lock', 'Bloqueio'], ['is-event', 'party', 'Evento']];
    const swatches = items.map(([status, icon, label]) => `<li><i class="swatch ${status}">${V.icon(icon)}</i>${label}</li>`).join('');
    return `<ul class="legend">${swatches}<li><i class="legend-holiday"></i>Feriado</li><li><i class="legend-today"></i>Hoje</li></ul>`;
  }

  function buildHeadRow() {
    let cells = '<div class="ag-label" role="columnheader">Unidade</div>';
    for (let day = 1; day <= V.month.days; day += 1) {
      const date = V.dayDate(day);
      const holiday = V.findHoliday(date);
      const title = holiday ? ` title="${esc(holiday)}"` : '';
      cells += `<div class="${dayClasses(date, 'ag-day')}" role="columnheader" data-col="${day}"${title}><small>${WEEKDAY_INITIALS[date.getDay()]}</small><span>${day}</span></div>`;
    }
    return `<div class="ag-row is-head" role="row">${cells}</div>`;
  }

  function buildOccupancyRow() {
    let cells = '<div class="ag-label is-occupancy" role="rowheader">Ocupação</div>';
    for (let day = 1; day <= V.month.days; day += 1) {
      const date = V.dayDate(day);
      const busy = busyUnitsOn(date);
      const level = Math.round((busy / V.units.length) * 4);
      cells += `<div class="${dayClasses(date, 'ag-occ')} level-${level}" role="cell" data-col="${day}" title="${busy} de ${V.units.length} unidades ocupadas">${busy}</div>`;
    }
    return `<div class="ag-row is-occupancy" role="row">${cells}</div>`;
  }

  function monthOccupancy(unitId) {
    let busy = 0;
    for (let day = 1; day <= V.month.days; day += 1) if (V.isNightBusy(unitId, V.dayDate(day))) busy += 1;
    return Math.round((busy / V.month.days) * 100);
  }

  function buildUnitLabel(unit) {
    const isEventSpace = unit.id === V.eventSpace.id;
    const detail = isEventSpace ? 'Até 200 pessoas' : `${monthOccupancy(unit.id)}% do mês`;
    return `<div class="ag-label" role="rowheader"><img src="${V.unitPhoto(unit.id)}" alt="" width="36" height="36" loading="lazy"><span><strong>${esc(unit.name)}</strong><small>${detail}</small></span></div>`;
  }

  V.panelAgendaParts = { STATUS_ICONS, dayClasses, dayColumn, barColumn, buildTodaySummary, buildLegend, buildHeadRow, buildOccupancyRow, buildUnitLabel };
}(window));
