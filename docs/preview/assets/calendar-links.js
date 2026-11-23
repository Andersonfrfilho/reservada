// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const LOCATION = 'Sítio da Véinha, Ibiraci-MG';
  const SITE_URL = 'https://www.sitiodaveinha.com.br/';
  const GOOGLE_TEMPLATE_URL = 'https://calendar.google.com/calendar/render';
  const SAO_PAULO_UTC_OFFSET_HOURS = 3;
  const ICS_LINE_LIMIT = 74;
  const events = new Map();

  function localToUtc(isoDate, hours, minutes) {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day, hours + SAO_PAULO_UTC_OFFSET_HOURS, minutes));
  }

  function formatUtcStamp(date) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }

  function stayEvent(booking) {
    const unit = V.findUnit(booking.unitId);
    const terms = V.stayTermsFor(booking.unitId);
    return {
      uid: `${booking.code}@reservada.demo`,
      title: `Sítio da Véinha · ${unit.name}`,
      start: localToUtc(booking.checkInISO, terms.checkInHour, 0),
      end: localToUtc(booking.checkOutISO, terms.checkOutHour, 0),
      description: `${unit.name} · ${V.formatGuestsLabel(booking.adults, booking.children)}. ${terms.summary} Reserva ${booking.code}: ${SITE_URL}`,
      alarmDescription: 'Sua estadia no Sítio da Véinha começa amanhã'
    };
  }

  function reminderEvent(reminder, booking) {
    const start = new Date(reminder.at.getTime());
    return {
      uid: `${booking.code}-${reminder.id}@reservada.demo`,
      title: `Lembrete: ${reminder.title}`,
      start,
      end: new Date(start.getTime() + 30 * 60 * 1000),
      description: `${reminder.message} Reserva ${booking.code}: ${SITE_URL}`,
      alarmDescription: reminder.title
    };
  }

  function googleUrl(event) {
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: event.title,
      dates: `${formatUtcStamp(event.start)}/${formatUtcStamp(event.end)}`,
      details: event.description,
      location: LOCATION
    });
    return `${GOOGLE_TEMPLATE_URL}?${params.toString()}`;
  }

  function escapeIcsText(text) {
    return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  function foldIcsLine(line) {
    const encoder = new TextEncoder();
    const chunks = [];
    let current = '';
    Array.from(line).forEach((character) => {
      if (encoder.encode(current + character).length > ICS_LINE_LIMIT) {
        chunks.push(current);
        current = '';
      }
      current += character;
    });
    chunks.push(current);
    return chunks.join('\r\n ');
  }

  function buildIcs(event) {
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ada Technology//Reservada//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${formatUtcStamp(new Date())}`,
      `DTSTART:${formatUtcStamp(event.start)}`,
      `DTEND:${formatUtcStamp(event.end)}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
      `DESCRIPTION:${escapeIcsText(event.description)}`,
      `LOCATION:${escapeIcsText(LOCATION)}`,
      `URL:${SITE_URL}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${escapeIcsText(event.alarmDescription)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
  }

  function downloadIcs(event) {
    const url = URL.createObjectURL(new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${event.uid.split('@')[0]}.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function calendarMenuHtml(event, label) {
    const id = `cal-${events.size + 1}`;
    events.set(id, event);
    const menuId = `${id}-menu`;
    return `<div class="calendar-menu" data-calendar-id="${id}"><button type="button" class="stay-action" data-calendar-toggle data-tip="Salve no Google Agenda ou no Apple Calendar" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}">${V.icon('calendar')}<span>${label ?? 'Adicionar à agenda'}</span>${V.icon('chevron-down')}</button><div class="calendar-options" id="${menuId}" role="menu" hidden><a role="menuitem" href="${googleUrl(event)}" target="_blank" rel="noopener noreferrer">${V.icon('calendar')}<span>Google Agenda</span></a><button type="button" role="menuitem" data-calendar-ics>${V.icon('download')}<span>Apple Calendar / Outlook (.ics)</span></button></div></div>`;
  }

  function setMenuOpen(menu, isOpen) {
    menu.querySelector('[data-calendar-toggle]').setAttribute('aria-expanded', String(isOpen));
    menu.querySelector('.calendar-options').hidden = !isOpen;
  }

  function closeAllMenus(except) {
    document.querySelectorAll('.calendar-menu').forEach((menu) => { if (menu !== except) setMenuOpen(menu, false); });
  }

  function handleMenuClick(event) {
    const menu = event.target.closest('.calendar-menu');
    closeAllMenus(menu);
    if (!menu) return;
    if (event.target.closest('[data-calendar-toggle]')) {
      const willOpen = menu.querySelector('.calendar-options').hidden;
      setMenuOpen(menu, willOpen);
      if (willOpen) menu.querySelector('[role="menuitem"]').focus();
      return;
    }
    if (event.target.closest('[data-calendar-ics]')) downloadIcs(events.get(menu.dataset.calendarId));
    if (event.target.closest('[role="menuitem"]')) setMenuOpen(menu, false);
  }

  function handleMenuKey(event) {
    if (event.key !== 'Escape') return;
    const menu = event.target.closest?.('.calendar-menu');
    if (!menu) return;
    setMenuOpen(menu, false);
    menu.querySelector('[data-calendar-toggle]').focus();
  }

  document.addEventListener('click', handleMenuClick);
  document.addEventListener('keydown', handleMenuKey);

  V.stayCalendarEvent = stayEvent;
  V.reminderCalendarEvent = reminderEvent;
  V.calendarGoogleUrl = googleUrl;
  V.buildCalendarIcs = buildIcs;
  V.calendarMenuHtml = calendarMenuHtml;
  V.findCalendarEvent = (id) => events.get(id);
  V.downloadCalendarIcs = downloadIcs;
}(window));
