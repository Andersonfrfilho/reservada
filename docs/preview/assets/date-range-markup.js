// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const WEEKDAY_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function addMonths(date, amount) {
    return new Date(date.getFullYear(), date.getMonth() + amount, 1);
  }

  function buildDayButton(date) {
    const holiday = V.findHoliday(date);
    const isSurcharge = V.isSurchargeNight(date);
    const classes = ['day'];
    if (isSurcharge) classes.push('is-weekend');
    if (holiday) classes.push('is-holiday');
    if (V.diffInDays(date, V.today) === 0) classes.push('is-today');
    const notes = [holiday ? `feriado: ${holiday}` : '', isSurcharge ? 'diária +20%' : ''].filter(Boolean).join(', ');
    const label = `${V.formatFullDate(date)}${notes ? `, ${notes}` : ''}`;
    const isToday = V.diffInDays(date, V.today) === 0;
    const tipParts = [date < V.today ? 'Data passada' : '', isToday ? 'Hoje' : '', holiday ? `Feriado: ${holiday}` : '', isSurcharge ? 'Sex, sáb e feriado: +20%' : ''].filter(Boolean);
    const title = tipParts.length ? ` data-tip="${V.escapeHtml(tipParts.join(' · '))}"` : '';
    const disabled = date < V.today ? ' disabled' : '';
    return `<button type="button" class="${classes.join(' ')}" data-iso="${V.toISO(date)}" aria-label="${V.escapeHtml(label)}" aria-pressed="false" tabindex="-1"${title}${disabled}><i class="day-band" aria-hidden="true"></i><span>${date.getDate()}</span></button>`;
  }

  function buildHolidayNotes(monthStart) {
    const holidays = V.listHolidaysInMonth(monthStart);
    if (holidays.length === 0) return '';
    const items = holidays.map(({ date, name }) => `<li><span class="holiday-day">${WEEKDAY_SHORT[date.getDay()]} ${date.getDate()}</span>${V.escapeHtml(name)}</li>`).join('');
    return `<ul class="holiday-notes" aria-label="Feriados do mês">${items}</ul>`;
  }

  function buildMonth(monthStart) {
    const total = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    const blanks = '<span class="day-blank"></span>'.repeat(monthStart.getDay());
    let days = '';
    for (let day = 1; day <= total; day += 1) days += buildDayButton(new Date(monthStart.getFullYear(), monthStart.getMonth(), day));
    const headers = WEEKDAY_HEADERS.map((letter) => `<span class="day-header" aria-hidden="true">${letter}</span>`).join('');
    const title = `${V.MONTH_NAMES[monthStart.getMonth()]} ${monthStart.getFullYear()}`;
    return `<section class="month" aria-label="${title}"><h3>${title}</h3><div class="month-grid">${headers}${blanks}${days}</div>${buildHolidayNotes(monthStart)}</section>`;
  }

  function nextWeekendStay() {
    let friday = V.addDays(V.today, 1);
    while (friday.getDay() !== 5) friday = V.addDays(friday, 1);
    const checkOut = V.addDays(friday, 2);
    return { checkIn: friday, checkOut, label: 'Próximo fim de semana', icon: 'sun', freeUnits: V.countFreeUnits(friday, checkOut) };
  }

  function listQuickPicks() {
    const holidayStays = V.listHolidayStays(3).map((stay) => ({ ...stay, label: `Feriado: ${stay.holidayName}`, icon: 'party' }));
    return [nextWeekendStay(), ...holidayStays];
  }

  function buildQuickPicks(picks) {
    const chips = picks.map((pick, index) => {
      const isSoldOut = pick.freeUnits === 0;
      const badge = isSoldOut ? 'Esgotado' : `${V.pluralize(pick.freeUnits, 'unidade livre', 'unidades livres')}`;
      return `<button type="button" class="quick-pick${isSoldOut ? ' is-sold-out' : ''}" data-pick="${index}"${isSoldOut ? ' disabled' : ''}>${V.icon(pick.icon)}<span><strong>${V.escapeHtml(pick.label)}</strong><small>${V.formatRangeLabel(pick.checkIn, pick.checkOut)}</small><em class="pick-badge">${badge}</em></span></button>`;
    }).join('');
    return `<div class="quick-picks" role="group" aria-label="Sugestões de datas">${chips}</div>`;
  }

  function buildEdgeTab(edge, label) {
    return `<button type="button" class="range-tab" data-edge="${edge}"><small>${label}</small><strong data-edge-value="${edge}"></strong></button>`;
  }

  function buildPopoverHtml(params) {
    const { viewMonth, monthCount, picks } = params;
    const months = Array.from({ length: monthCount }, (_, index) => buildMonth(addMonths(viewMonth, index))).join('');
    const isAtStart = viewMonth <= startOfMonth(V.today);
    const nav = `<button type="button" class="icon-button" data-nav="-1" aria-label="Mês anterior"${isAtStart ? ' disabled' : ''}>${V.icon('chevron-left')}</button><button type="button" class="icon-button" data-nav="1" aria-label="Próximo mês">${V.icon('chevron-right')}</button>`;
    const head = `<div class="popover-head"><div class="range-tabs">${buildEdgeTab('in', 'Entrada')}${V.icon('arrow-right')}${buildEdgeTab('out', 'Saída')}</div><div class="month-nav">${nav}</div></div>`;
    const legend = '<span class="weekend-legend"><i class="weekend-dot"></i>Sex, sáb e feriado: +20%</span><span class="weekend-legend"><i class="holiday-ring"></i>Feriado</span>';
    const foot = `<div class="popover-foot"><div class="legends">${legend}</div><strong data-summary></strong><div class="foot-actions"><button type="button" class="btn btn-ghost btn-small" data-clear>Limpar</button><button type="button" class="btn btn-primary btn-small" data-close>Pronto</button></div></div>`;
    return `${head}${buildQuickPicks(picks)}<div class="months">${months}</div>${foot}`;
  }

  V.dateRangeMarkup = { startOfMonth, addMonths, listQuickPicks, buildPopoverHtml };
}(window));
