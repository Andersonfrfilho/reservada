// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function isDayOff(date) {
    return date.getDay() === 0 || date.getDay() === 6 || Boolean(V.findHoliday(date));
  }

  function expandBlock(block) {
    let { start, end } = block;
    while (isDayOff(V.addDays(start, -1))) start = V.addDays(start, -1);
    while (isDayOff(V.addDays(end, 1))) end = V.addDays(end, 1);
    return { start, end };
  }

  function bridgeBlock(block) {
    let { start, end } = block;
    if (isDayOff(V.addDays(start, -2)) && !isDayOff(V.addDays(start, -1))) start = V.addDays(start, -1);
    if (isDayOff(V.addDays(end, 2)) && !isDayOff(V.addDays(end, 1))) end = V.addDays(end, 1);
    return expandBlock({ start, end });
  }

  function namesInBlock(block) {
    const names = [];
    for (let date = block.start; date <= block.end; date = V.addDays(date, 1)) {
      const name = V.findHoliday(date);
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  }

  function joinNames(names) {
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0];
  }

  function countFreeUnits(checkIn, checkOut) {
    return V.listAvailableUnits({ checkInISO: V.toISO(checkIn), checkOutISO: V.toISO(checkOut), guests: 1 }).length;
  }

  function listHolidayStays(limit) {
    const stays = [];
    V.HOLIDAYS.forEach(([iso]) => {
      const date = V.parseISO(iso);
      if (date <= V.today || stays.some((stay) => date >= stay.checkIn && date <= stay.checkOut)) return;
      const block = bridgeBlock(expandBlock({ start: date, end: date }));
      const checkIn = V.addDays(block.start, -1);
      if (checkIn < V.today) return;
      stays.push({ checkIn, checkOut: block.end, holidayName: joinNames(namesInBlock(block)), freeUnits: countFreeUnits(checkIn, block.end) });
    });
    return stays.slice(0, limit);
  }

  function listHolidaysInMonth(monthStart) {
    return V.HOLIDAYS
      .map(([iso, name]) => ({ date: V.parseISO(iso), name }))
      .filter(({ date }) => date.getFullYear() === monthStart.getFullYear() && date.getMonth() === monthStart.getMonth());
  }

  V.listHolidayStays = listHolidayStays;
  V.listHolidaysInMonth = listHolidaysInMonth;
  V.countFreeUnits = countFreeUnits;
}(window));
