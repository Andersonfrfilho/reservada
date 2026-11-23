// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = V.escapeHtml;
  const STATUS_FILTERS = [
    { id: 'all', label: 'Todas' },
    { id: 'confirmed', label: 'Confirmadas' },
    { id: 'pending', label: 'Aguardando pagamento' },
    { id: 'event', label: 'Eventos' },
    { id: 'expired', label: 'Expiradas' }
  ];
  const ALL = 'all';

  function describeMethod(booking) {
    if (!booking.paymentMethod) return '—';
    const method = V.findPaymentMethod(booking.paymentMethod);
    const suffix = booking.paymentMethod === 'card' && booking.installments > 1 ? ` · ${booking.installments}x` : '';
    return `${V.icon(method.icon)}<span>${esc(method.label)}${suffix}</span>`;
  }

  function describeChannel(booking) {
    const channel = V.findChannel(booking.channel);
    return `${V.icon(channel.icon)}<span>${esc(channel.id)}</span>`;
  }

  function describePaid(booking) {
    if (booking.amountPaid > 0) {
      const balance = booking.total - booking.amountPaid;
      return `<strong>${V.formatBRL(booking.amountPaid)}</strong>${balance > 0 ? `<small>Saldo ${V.formatBRL(balance)}</small>` : '<small>Quitado</small>'}`;
    }
    return '<small>Aguardando</small>';
  }

  function buildSelect(id, label, options) {
    const items = options.map((option) => `<option value="${esc(option.id)}">${esc(option.label)}</option>`).join('');
    return `<label class="select-filter" for="${id}"><span>${label}</span><select id="${id}"><option value="${ALL}">Todos</option>${items}</select></label>`;
  }

  function buildBreakdown(bookings) {
    const totals = new Map();
    bookings.filter((booking) => booking.amountPaid > 0).forEach((booking) => totals.set(booking.paymentMethod, (totals.get(booking.paymentMethod) ?? 0) + booking.amountPaid));
    const grand = [...totals.values()].reduce((sum, value) => sum + value, 0);
    const items = V.ALL_PAYMENT_METHODS.filter((method) => totals.has(method.id)).map((method) => {
      const share = Math.round((totals.get(method.id) / grand) * 100);
      return `<li><span class="pay-icon">${V.icon(method.icon)}</span><span><small>${esc(method.label)}</small><strong>${V.formatBRL(totals.get(method.id))}</strong></span><em>${share}%</em></li>`;
    }).join('');
    return `<section class="pay-breakdown" aria-label="Recebido por forma de pagamento"><h2>${V.icon('wallet')}Recebido no mês <strong>${V.formatBRL(grand)}</strong></h2><ul>${items}</ul></section>`;
  }

  function buildRow(booking, unitName, formatRange) {
    return `<tr data-booking="${esc(booking.id)}" tabindex="0"><td data-label="Reserva" class="muted">${esc(booking.id)}</td><td data-label="Hóspede"><strong>${esc(booking.guest)}</strong></td><td data-label="Unidade">${esc(unitName(booking.unitId))}</td><td data-label="Período">${esc(formatRange(booking))}</td><td data-label="Canal"><span class="cell-icon">${describeChannel(booking)}</span></td><td data-label="Pagamento"><span class="cell-icon">${describeMethod(booking)}</span></td><td data-label="Valor">${V.formatBRL(booking.total)}</td><td data-label="Pago"><span class="cell-paid">${describePaid(booking)}</span></td><td data-label="Status"><span class="chip is-${booking.status}">${esc(V.statusLabels[booking.status])}</span></td></tr>`;
  }

  function renderPanelBookings(params) {
    const { view, unitName, formatRange, onOpen } = params;
    const filters = { status: ALL, channel: ALL, payment: ALL };
    const listed = V.bookings.filter((booking) => booking.status !== 'blocked');
    const channels = V.BOOKING_CHANNELS.filter((channel) => listed.some((booking) => booking.channel === channel.id)).map((channel) => ({ id: channel.id, label: channel.id }));
    const methods = V.ALL_PAYMENT_METHODS.map((method) => ({ id: method.id, label: method.label }));
    const statusButtons = STATUS_FILTERS.map((filter) => `<button type="button" class="filter" data-status="${filter.id}" aria-pressed="${filter.id === ALL}">${filter.label}</button>`).join('');
    view.innerHTML = `${buildBreakdown(listed)}<div class="booking-toolbar"><div class="filters" role="group" aria-label="Filtrar por status">${statusButtons}</div><div class="select-filters">${buildSelect('channelFilter', 'Canal', channels)}${buildSelect('paymentFilter', 'Pagamento', methods)}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Reserva</th><th>Hóspede</th><th>Unidade</th><th>Período</th><th>Canal</th><th>Pagamento</th><th>Valor</th><th>Pago</th><th>Status</th></tr></thead><tbody id="bookingRows"></tbody></table></div>`;
    const body = view.querySelector('#bookingRows');

    function fill() {
      const rows = listed
        .filter((booking) => filters.status === ALL || booking.status === filters.status)
        .filter((booking) => filters.channel === ALL || booking.channel === filters.channel)
        .filter((booking) => filters.payment === ALL || booking.paymentMethod === filters.payment)
        .sort((first, second) => first.startISO.localeCompare(second.startISO));
      body.innerHTML = rows.length > 0 ? rows.map((booking) => buildRow(booking, unitName, formatRange)).join('') : '<tr><td class="table-empty" colspan="9">Nenhuma reserva neste filtro.</td></tr>';
    }

    function openRow(row) {
      const booking = V.bookings.find((entry) => entry.id === row.dataset.booking);
      if (booking) onOpen(booking, row);
    }

    view.querySelectorAll('[data-status]').forEach((button) => button.addEventListener('click', () => {
      filters.status = button.dataset.status;
      view.querySelectorAll('[data-status]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      fill();
    }));
    view.querySelector('#channelFilter').addEventListener('change', (event) => { filters.channel = event.target.value; fill(); });
    view.querySelector('#paymentFilter').addEventListener('change', (event) => { filters.payment = event.target.value; fill(); });
    body.addEventListener('click', (event) => { const row = event.target.closest('tr[data-booking]'); if (row) openRow(row); });
    body.addEventListener('keydown', (event) => {
      const row = event.target.closest('tr[data-booking]');
      if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openRow(row); }
    });
    fill();
  }

  V.renderPanelBookings = renderPanelBookings;
  V.describeBookingPayment = (booking) => (booking.paymentMethod ? V.describePayment(booking.paymentMethod, booking.installments) : '—');
}(window));
