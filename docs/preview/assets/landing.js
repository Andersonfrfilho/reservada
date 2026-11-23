// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  document.querySelectorAll('[data-year]').forEach((node) => { node.textContent = new Date().getFullYear(); });

  const [houseOffer, ...chaletOffers] = V.lodgingOffers;
  document.getElementById('houseOffer').append(V.renderOfferCard(houseOffer, 'feature'));
  const LANDING_CARD_LIMIT = 3;
  const offerGrids = [
    [document.getElementById('chaletGrid'), chaletOffers],
    [document.getElementById('eventPackages'), V.eventOffers]
  ];
  offerGrids.forEach(([grid, offers]) => {
    offers.slice(0, LANDING_CARD_LIMIT).forEach((offer) => grid.append(V.renderOfferCard(offer, 'compact')));
    V.observeReveals(grid);
  });
  document.querySelectorAll('[data-see-all]').forEach((link) => {
    const type = V.CATALOG_TYPES.find((entry) => entry.id === link.dataset.seeAll);
    const count = V.allOffers().filter((offer) => V.catalogTypeOf(offer) === type).length;
    link.innerHTML = `${V.icon('arrow-right')}<span>Ver todos (${count})</span>`;
  });
  V.observeReveals(document.getElementById('houseOffer'));
  V.initGallery(document.getElementById('gallery'));
  document.getElementById('paymentInfo').innerHTML = V.paymentInfoHtml('full');
  document.getElementById('distanceWidget').innerHTML = V.distanceWidgetHtml();

  const resultsBox = document.getElementById('availabilityResults');
  const form = document.getElementById('availabilityForm');
  let preferredUnitId = null;
  const entryParams = new URLSearchParams(window.location.search);

  function readInitialStay() {
    const checkIn = entryParams.get('entrada');
    const checkOut = entryParams.get('saida');
    const hasRange = Boolean(checkIn && checkOut && checkIn < checkOut);
    const adults = Number(entryParams.get('adultos'));
    const children = Number(entryParams.get('criancas'));
    return {
      checkIn: hasRange ? V.parseISO(checkIn) : undefined,
      checkOut: hasRange ? V.parseISO(checkOut) : undefined,
      adults: adults >= 1 ? adults : undefined,
      children: children >= 0 && entryParams.has('criancas') ? children : undefined
    };
  }

  const fields = V.createBookingFields({
    datesRoot: document.getElementById('datesField'),
    guestsRoot: document.getElementById('guestsField'),
    initial: readInitialStay(),
    onChange: renderResults
  });

  function emptyMessage(text) {
    resultsBox.innerHTML = `<p class="availability-empty">${V.icon('calendar')}<span>${text}</span></p>`;
  }

  function openCheckoutFor(unitId, selection, extras) {
    V.openCheckout({ unitId, checkInISO: V.toISO(selection.checkIn), checkOutISO: V.toISO(selection.checkOut), adults: selection.adults, children: selection.children, ...extras });
  }

  function renderResults() {
    const selection = fields.getSelection();
    resultsBox.textContent = '';
    if (!selection.checkIn || !selection.checkOut) return emptyMessage('Escolha a data de entrada e a de saída.');
    const available = V.listAvailableUnits({ checkInISO: V.toISO(selection.checkIn), checkOutISO: V.toISO(selection.checkOut), guests: selection.guests });
    if (available.length === 0) return emptyMessage('Sem unidade livre nessas datas. Que tal falar pelo chat?');
    const ordered = [...available].sort((first, second) => Number(second.unit.id === preferredUnitId) - Number(first.unit.id === preferredUnitId));
    const missed = preferredUnitId && !available.some((entry) => entry.unit.id === preferredUnitId);
    resultsBox.insertAdjacentHTML('beforeend', V.availabilityHeaderHtml(available.length, selection));
    if (missed) resultsBox.insertAdjacentHTML('beforeend', `<p class="availability-empty">${V.icon('calendar')}<span>${V.escapeHtml(V.findUnit(preferredUnitId).name)} está ocupado ou não comporta o grupo. Veja as alternativas.</span></p>`);
    ordered.forEach((entry, index) => {
      const card = V.buildAvailabilityCard({ entry, selection, isPreferred: entry.unit.id === preferredUnitId, onBook: (extras) => openCheckoutFor(entry.unit.id, selection, extras) });
      card.style.setProperty('--stagger-index', String(index));
      resultsBox.append(card);
    });
    resultsBox.classList.remove('stagger-in');
    void resultsBox.offsetWidth;
    resultsBox.classList.add('stagger-in');
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    renderResults();
  });


  function pickUnit(unitId) {
    preferredUnitId = unitId;
    renderResults();
    document.getElementById('disponibilidade').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => fields.openDates(), 500);
  }

  V.pickUnit = pickUnit;

  function applyEntryParams() {
    const unitId = entryParams.get('unidade');
    if (unitId && V.findUnit(unitId)) return pickUnit(unitId);
    if (entryParams.has('entrada')) return document.getElementById('disponibilidade').scrollIntoView({ block: 'start' });
    if (entryParams.has('chat')) V.openChat();
  }

  renderResults();
  applyEntryParams();
}());
