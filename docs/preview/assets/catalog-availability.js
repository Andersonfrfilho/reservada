// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const FRIDAY = 5;
  const PACKAGE_NIGHTS = 2;
  const HOUSE_PACKAGE_PRICE = 4500;
  const RESTAURANT_DAYS = [5, 6, 0];
  const FREE_BADGE = 'Livre nessas datas';

  function freeLodging(selection) {
    return V.listAvailableUnits({ checkInISO: V.toISO(selection.checkIn), checkOutISO: V.toISO(selection.checkOut), guests: selection.guests });
  }

  function lodgingAvailability(offer, selection, freeEntries) {
    const entry = freeEntries.find((candidate) => candidate.unit.id === offer.id);
    if (!entry) return { available: false, badge: 'Ocupado ou não comporta o grupo' };
    if (offer.kind === 'chalet') return { available: true, badge: FREE_BADGE, price: { label: V.pluralize(entry.stay.nights, 'noite', 'noites'), value: V.formatBRL(entry.stay.total), note: 'para essas datas' } };
    const isPackage = selection.checkIn.getDay() === FRIDAY && V.diffInDays(selection.checkIn, selection.checkOut) === PACKAGE_NIGHTS;
    if (isPackage) return { available: true, badge: FREE_BADGE, price: { label: 'Pacote fim de semana', value: V.formatBRL(HOUSE_PACKAGE_PRICE), note: 'sexta 10h → domingo 18h' } };
    return { available: true, badge: FREE_BADGE, price: { label: 'Para essas datas', value: 'Sob consulta', note: 'vendida como pacote sex → dom' } };
  }

  function eventAvailability(offer, selection) {
    const result = V.evaluateEventSelection({ offerId: offer.id, date: selection.checkIn, guests: selection.guests });
    if (!result.ok) return { available: false, badge: result.message.replace(/\.$/, '') };
    return { available: true, badge: 'Data livre', price: { label: V.formatFullDate(selection.checkIn), value: V.formatBRL(result.total), note: `sinal de ${V.formatBRL(result.deposit)} por Pix` } };
  }

  function restaurantAvailability(selection) {
    for (let date = selection.checkIn; date <= selection.checkOut; date = V.addDays(date, 1)) {
      if (RESTAURANT_DAYS.includes(date.getDay())) return { available: true, badge: 'Aberto nessas datas' };
    }
    return { available: false, badge: 'Fechado nessas datas (abre sex a dom)' };
  }

  function catalogAvailability(offers, selection) {
    const freeEntries = freeLodging(selection);
    return new Map(offers.map((offer) => {
      if (offer.bookUnitId) return [offer.id, lodgingAvailability(offer, selection, freeEntries)];
      if (offer.kind === 'event') return [offer.id, eventAvailability(offer, selection)];
      if (offer.kind === 'restaurant') return [offer.id, restaurantAvailability(selection)];
      return [offer.id, { available: true, badge: 'Para hóspedes' }];
    }));
  }

  V.catalogAvailability = catalogAvailability;
}(window));
