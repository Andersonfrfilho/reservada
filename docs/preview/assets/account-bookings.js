// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const MAPS_URL = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Sítio da Véinha Ibiraci MG');
  const UPCOMING = ['confirmed', 'pending'];

  function loadNewReservations() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(V.NEW_RESERVATIONS_KEY) ?? '[]');
      return stored.map((entry) => ({ ...entry, status: 'confirmed' }));
    } catch (error) {
      return [];
    }
  }

  function mergeBookings(account) {
    const known = new Set(account.bookings.map((booking) => booking.code));
    const fresh = loadNewReservations().filter((booking) => !known.has(booking.code));
    return [...fresh, ...account.bookings];
  }

  function actionButton(action, iconName, label, extraClass) {
    return `<button type="button" class="stay-action${extraClass ? ` ${extraClass}` : ''}" data-action="${action}">${V.icon(iconName)}<span>${label}</span></button>`;
  }

  function actionLink(href, iconName, label, attributes) {
    return `<a class="stay-action" href="${href}" ${attributes ?? ''}>${V.icon(iconName)}<span>${label}</span></a>`;
  }

  function buildActions(booking) {
    if (booking.status === 'completed') return actionButton('rebook', 'refresh', 'Reservar de novo');
    if (booking.status === 'cancelled') return actionButton('rebook', 'refresh', 'Reservar de novo');
    const items = [];
    if (booking.status === 'pending') items.push(actionButton('pix', 'wallet', 'Pagar', 'is-primary'));
    items.push(V.calendarMenuHtml(V.stayCalendarEvent(booking)));
    if (booking.status === 'confirmed') items.push(actionLink(MAPS_URL, 'compass', 'Como chegar', 'target="_blank" rel="noopener noreferrer"'));
    items.push(`<a class="icon-button wa-alt" href="whatsapp.html" aria-label="Prefere pelo WhatsApp?" title="Prefere pelo WhatsApp?">${V.icon('whatsapp')}</a>`);
    items.push(actionButton('cancel', 'x-circle', 'Cancelar', 'is-danger'));
    return items.join('');
  }

  function buildCard(booking, isHero) {
    const unit = V.findUnit(booking.unitId);
    const meta = V.STATUS_META[booking.status];
    const checkIn = V.parseISO(booking.checkInISO);
    const checkOut = V.parseISO(booking.checkOutISO);
    const countdown = UPCOMING.includes(booking.status) ? `<p class="stay-countdown">${V.icon('clock')}<strong>${V.describeCountdown(booking)}</strong></p>` : '';
    const card = document.createElement('article');
    card.className = isHero ? 'stay-card is-hero' : 'stay-card';
    card.setAttribute('data-reveal', '');
    card.innerHTML = `<img src="${V.unitPhoto(unit.id)}" alt="${V.escapeHtml(V.unitPhotoAlt(unit.id))}" loading="lazy" decoding="async" width="480" height="320"><div class="stay-body"><div class="stay-top"><h3>${V.escapeHtml(unit.name)}</h3><span class="status-chip ${meta.className}">${V.icon(meta.icon)}${meta.label}</span></div><p class="stay-line">${V.icon('calendar')}${V.formatRangeLabel(checkIn, checkOut)}</p><p class="stay-line">${V.icon('users')}${V.formatGuestsLabel(booking.adults, booking.children)}</p>${countdown}<p class="stay-code">${V.icon('receipt')}${V.escapeHtml(booking.code)}</p><div class="stay-actions">${buildActions(booking)}</div></div>`;
    return card;
  }

  function openCancelModal(booking, onConfirmed) {
    const quote = V.cancellationQuote(booking);
    const rows = V.REFUND_POLICY.map((entry) => `<li class="${entry === quote.rule ? 'is-applied' : ''}"><span>${entry.label}</span><strong>${entry.percent}%</strong></li>`).join('');
    const outcome = quote.paidDeposit > 0
      ? `<p class="refund-result">${V.icon('receipt')}<span>Reembolso do sinal: <strong>${V.formatBRL(quote.refund)}</strong> de ${V.formatBRL(quote.paidDeposit)}</span></p>`
      : `<p class="refund-result">${V.icon('check-circle')}<span>Nenhum pagamento feito. A unidade volta para a agenda.</span></p>`;
    const modal = V.openModal({ title: 'Cancelar reserva', html: `<p class="modal-lead">${V.icon('clock')}Faltam <strong>${Math.max(0, quote.days)} dias</strong> para o check-in.</p><ul class="policy-list">${rows}</ul>${outcome}<div class="checkout-actions"><button type="button" class="btn btn-ghost" data-modal-close>Manter reserva</button><button type="button" class="btn btn-danger" data-confirm-cancel>${V.icon('x-circle')}Cancelar reserva</button></div>` });
    modal.element.querySelector('[data-confirm-cancel]').addEventListener('click', () => {
      booking.status = 'cancelled';
      modal.close();
      V.showToast('Reserva cancelada');
      onConfirmed();
    });
  }

  function openPix(booking, onPaid) {
    V.openCheckout({ ...booking, startStep: 3, existingCode: booking.code, guest: { name: 'Marina Souza', phone: '(35) 9 9812-3456' }, onPaid: () => { booking.status = 'confirmed'; onPaid(); } });
  }

  function rebook(booking) {
    const checkIn = V.scenario.start;
    V.openCheckout({ unitId: booking.unitId, checkInISO: V.toISO(checkIn), checkOutISO: V.toISO(V.addDays(checkIn, 2)), adults: booking.adults, children: booking.children });
  }

  function section(title, iconName, cards) {
    const wrapper = document.createElement('section');
    wrapper.className = 'stay-section';
    wrapper.innerHTML = `<h2>${V.icon(iconName)}${title}</h2>`;
    const list = document.createElement('div');
    list.className = 'stay-list';
    cards.forEach((card) => list.append(card));
    wrapper.append(list);
    return wrapper;
  }

  function renderBookingsTab(container, account) {
    const bookings = mergeBookings(account);
    const upcoming = bookings.filter((booking) => UPCOMING.includes(booking.status)).sort((first, second) => first.checkInISO.localeCompare(second.checkInISO));
    const history = bookings.filter((booking) => !UPCOMING.includes(booking.status)).sort((first, second) => second.checkInISO.localeCompare(first.checkInISO));
    container.textContent = '';
    const refresh = () => { account.bookings = bookings; renderBookingsTab(container, account); V.observeReveals(container); };
    const handlers = { pix: (booking) => openPix(booking, refresh), cancel: (booking) => openCancelModal(booking, refresh), rebook };
    const bind = (card, booking) => card.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button) handlers[button.dataset.action](booking);
    });
    const upcomingCards = upcoming.map((booking, index) => { const card = buildCard(booking, index === 0); bind(card, booking); return card; });
    const historyCards = history.map((booking) => { const card = buildCard(booking, false); bind(card, booking); return card; });
    if (upcomingCards.length === 0) container.insertAdjacentHTML('beforeend', `<p class="empty-note">${V.icon('calendar')}Nenhuma estadia marcada.</p>`);
    else container.append(section('Próximas estadias', 'key', upcomingCards));
    if (historyCards.length > 0) container.append(section('Histórico', 'history', historyCards));
    account.bookings = bookings;
  }

  V.renderBookingsTab = renderBookingsTab;
}(window));
