// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function createBookingFields(params) {
    const { datesRoot, guestsRoot, onChange } = params;
    const initial = params.initial ?? {};
    const initialStart = initial.startEmpty ? null : initial.checkIn ?? V.scenario.start;
    const dates = V.createDateRangePicker({
      root: datesRoot,
      checkIn: initialStart,
      checkOut: initial.startEmpty ? null : initial.checkOut ?? V.addDays(initialStart, 2),
      onChange: () => onChange(readSelection())
    });
    const guests = V.createGuestsPicker({ root: guestsRoot, adults: initial.adults ?? 2, children: initial.children ?? 0, onChange: () => onChange(readSelection()) });

    function readSelection() {
      const { checkIn, checkOut } = dates.getRange();
      const { adults, children } = guests.getGuests();
      return { checkIn, checkOut, adults, children, guests: adults + children };
    }

    return { getSelection: readSelection, openDates: dates.open, clearDates: dates.clear, setGuests: guests.setGuests };
  }

  V.createBookingFields = createBookingFields;
}(window));
