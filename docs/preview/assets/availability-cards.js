// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(text);
  const FRIDAY = 5;
  const WEEKEND_PACKAGE_NIGHTS = 2;

  function stayQuery(selection) {
    return new URLSearchParams({
      entrada: V.toISO(selection.checkIn),
      saida: V.toISO(selection.checkOut),
      adultos: String(selection.adults),
      criancas: String(selection.children)
    }).toString();
  }

  function isWeekendPackage(selection) {
    return selection.checkIn.getDay() === FRIDAY && V.diffInDays(selection.checkIn, selection.checkOut) === WEEKEND_PACKAGE_NIGHTS;
  }

  function findHolidayInRange(checkIn, checkOut) {
    for (let date = checkIn; date < checkOut; date = V.addDays(date, 1)) {
      const name = V.findHoliday(date) ?? V.findHoliday(V.addDays(date, 1));
      if (name) return name;
    }
    return undefined;
  }

  function surchargeNote(stay, selection) {
    if (stay.weekendNights === 0) return 'sem acréscimo de fim de semana';
    const holidayName = findHolidayInRange(selection.checkIn, selection.checkOut);
    return holidayName ? `inclui +20% do feriado (${holidayName})` : 'inclui +20% sex e sáb';
  }

  function chaletPricing(stay, selection) {
    return {
      caption: V.pluralize(stay.nights, 'noite', 'noites'),
      value: V.formatBRL(stay.total),
      note: surchargeNote(stay, selection),
      action: `<button type="button" class="btn btn-primary btn-small" data-book>${V.icon('key')}<span>Reservar agora</span></button>`
    };
  }

  const HOUSE_PACKAGE_PRICE = 4500;

  function housePackageStay() {
    return { nights: WEEKEND_PACKAGE_NIGHTS, weekendNights: 0, base: HOUSE_PACKAGE_PRICE, surcharge: 0, total: HOUSE_PACKAGE_PRICE, deposit: Math.round(HOUSE_PACKAGE_PRICE * V.DEPOSIT_RATE * 100) / 100, packageLabel: 'Pacote fim de semana (sex 10h → dom 18h)' };
  }

  function housePricing(selection) {
    if (isWeekendPackage(selection)) {
      return { caption: 'Pacote fim de semana', value: V.formatBRL(HOUSE_PACKAGE_PRICE), note: 'sexta 10h → domingo 18h', action: `<button type="button" class="btn btn-primary btn-small" data-book>${V.icon('key')}<span>Reservar agora</span></button>`, bookExtras: { packageStay: housePackageStay() } };
    }
    return { caption: 'Para essas datas', value: 'Sob consulta', note: 'vendida como pacote de sex 10h a dom 18h', action: `<button type="button" class="btn btn-primary btn-small" data-quote-stay>${V.icon('edit')}<span>Pedir orçamento</span></button>` };
  }

  function buildAvailabilityCard(params) {
    const { entry, selection, isPreferred, onBook } = params;
    const offer = V.findOffer(entry.unit.id);
    const href = V.offerDetailHref(offer, stayQuery(selection));
    const pricing = offer.kind === 'house' ? housePricing(selection) : chaletPricing(entry.stay, selection);
    const card = document.createElement('article');
    card.className = `offer-card result-offer${isPreferred ? ' is-preferred' : ''}`;
    card.innerHTML = `${V.offerMediaHtml(offer, href)}<div class="offer-body"><span class="offer-eyebrow">${esc(offer.eyebrow)}</span><h3><a href="${href}">${esc(offer.title)}</a></h3><p class="offer-summary offer-summary-short">${esc(offer.summary)}</p><ul class="pill-list">${V.pillsHtml(offer.pills.slice(0, V.MAX_CARD_PILLS))}</ul><div class="offer-foot"><p class="offer-price"><small>${esc(pricing.caption)}</small><strong>${esc(pricing.value)}</strong><span>${esc(pricing.note)}</span></p><div class="offer-actions">${pricing.action}<a class="btn btn-ghost btn-small" href="${href}">${V.icon('arrow-right')}<span>Detalhes</span></a>${V.whatsappAltHtml()}</div></div></div>`;
    card.querySelector('[data-book]')?.addEventListener('click', () => onBook(pricing.bookExtras));
    card.querySelector('[data-quote-stay]')?.addEventListener('click', () => V.openQuoteRequest({ offerId: offer.id, checkInISO: V.toISO(selection.checkIn), checkOutISO: V.toISO(selection.checkOut), guests: selection.guests }));
    return card;
  }

  function availabilityHeaderHtml(count, selection) {
    const title = count === 1 ? '1 opção livre' : `${count} opções livres`;
    const range = `${V.formatDayMonth(selection.checkIn)} a ${V.formatDayMonth(selection.checkOut)}`;
    return `<header class="results-head"><h3>${V.icon('check-circle')}<span>${title}</span></h3><p>${esc(range)} · ${esc(V.formatGuestsLabel(selection.adults, selection.children))}</p></header>`;
  }

  V.stayQuery = stayQuery;
  V.buildAvailabilityCard = buildAvailabilityCard;
  V.availabilityHeaderHtml = availabilityHeaderHtml;
}(window));
