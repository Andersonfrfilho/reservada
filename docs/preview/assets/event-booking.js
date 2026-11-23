// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const F = () => V.portalForm;
  const HOLD_SECONDS = 24 * 60 * 60;
  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
  const WEEKDAYS = [1, 2, 3, 4];
  const WEEKEND = [5, 6, 0];
  // Day restrictions follow the package names in the client's document; the fim-de-semana window is an inference to confirm.
  const EVENT_RULES = {
    'evento-semana': { days: WEEKDAYS, dayNote: 'Este pacote é só de segunda a quinta.', price: () => 5000 },
    'evento-fim-de-semana': { days: WEEKEND, dayNote: 'Este pacote é de sexta a domingo.', price: () => 21000 },
    'evento-master': { days: ALL_DAYS, dayNote: '', price: () => 28000 },
    'festa-casa-da-roca': { days: ALL_DAYS, dayNote: '', price: (date) => (WEEKDAYS.includes(date.getDay()) ? 2500 : 3800) }
  };
  let reservationCounter = 300;

  function isDateTaken(date) {
    const dayOfYear = V.diffInDays(new Date(date.getFullYear(), 0, 0), date);
    return V.toISO(date) === V.toISO(V.dayDate(V.eventDay)) || dayOfYear % 9 === 4;
  }

  function evaluate(selection) {
    const offer = V.findOffer(selection.offerId);
    const rule = EVENT_RULES[offer.id];
    if (!selection.date) return { ok: false, message: 'Escolha a data do evento.' };
    if (selection.date <= V.today) return { ok: false, message: 'Escolha uma data a partir de amanhã.' };
    if (!rule.days.includes(selection.date.getDay())) return { ok: false, message: rule.dayNote };
    if (isDateTaken(selection.date)) return { ok: false, message: 'Essa data já está reservada. Tente outro dia.' };
    if (!(selection.guests >= 1)) return { ok: false, message: 'Informe o número de convidados.' };
    if (selection.guests > offer.capacity) return { ok: false, message: `Este pacote recebe até ${offer.capacity} convidados.` };
    const total = rule.price(selection.date);
    const deposit = Math.round(total * V.DEPOSIT_RATE * 100) / 100;
    return { ok: true, offer, total, deposit, message: `Data livre · ${V.formatBRL(total)} · sinal de ${V.formatBRL(deposit)} por Pix` };
  }

  function selectionStepHtml(selection) {
    const options = V.eventOffers.map((offer) => `<option value="${offer.id}"${offer.id === selection.offerId ? ' selected' : ''}>${V.escapeHtml(offer.title)} · até ${offer.capacity}</option>`).join('');
    const minDate = V.toISO(V.addDays(V.today, 1));
    const fields = [
      F().fieldHtml({ id: 'eventPackage', label: 'Pacote', icon: 'party', control: `<select id="eventPackage" name="package">${options}</select>` }),
      F().fieldHtml({ id: 'eventDate', label: 'Data do evento', icon: 'calendar', control: `<input id="eventDate" name="date" type="date" min="${minDate}" value="${selection.date ? V.toISO(selection.date) : ''}">` }),
      F().fieldHtml({ id: 'eventGuests', label: 'Convidados', icon: 'users', control: `<input id="eventGuests" name="guests" type="number" inputmode="numeric" min="1" value="${selection.guests}">` })
    ].join('');
    return `<h3 tabindex="-1" class="step-title">Data e convidados</h3><form class="guest-form" data-event-form novalidate>${fields}<p class="event-status" data-event-status aria-live="polite"></p><div class="checkout-actions"><button type="submit" class="btn btn-primary" data-event-next>${V.icon('arrow-right')}<span>Continuar</span></button></div></form>`;
  }

  function renderStatus(form, result) {
    const status = form.querySelector('[data-event-status]');
    status.className = `event-status ${result.ok ? 'is-ok' : 'is-blocked'}`;
    status.innerHTML = `${V.icon(result.ok ? 'check-circle' : 'x-circle')}<span>${V.escapeHtml(result.message)}</span>`;
    form.querySelector('[data-event-next]').disabled = !result.ok;
  }

  function readSelection(form) {
    const dateValue = form.querySelector('#eventDate').value;
    return { offerId: form.querySelector('#eventPackage').value, date: dateValue ? V.parseISO(dateValue) : null, guests: Number(form.querySelector('#eventGuests').value) };
  }

  function contactStepHtml() {
    return `<h3 tabindex="-1" class="step-title">Seus dados</h3><form class="guest-form" data-contact-form novalidate>${F().contactFieldsHtml('para receber o contrato')}<div class="checkout-actions"><button type="button" class="btn btn-ghost" data-back>Voltar</button><button type="submit" class="btn btn-primary">${V.icon('arrow-right')}<span>Ir para o Pix</span></button></div></form>`;
  }

  function summaryRowsHtml(selection, result) {
    const rows = [['Pacote', result.offer.title], ['Data', V.formatFullDate(selection.date)], ['Convidados', String(selection.guests)], ['Valor do pacote', V.formatBRL(result.total)], ['Sinal agora (Pix)', V.formatBRL(result.deposit)]];
    return `<dl class="price-list">${rows.map(([term, value]) => `<div><dt>${V.escapeHtml(term)}</dt><dd>${V.escapeHtml(value)}</dd></div>`).join('')}</dl>`;
  }

  const CONTRACT_NOTE = 'Pré-reserva de 24 h. A data fica confirmada com o sinal pago e o contrato assinado: a equipe envia o contrato depois do Pix.';

  function successHtml(selection, result, code) {
    return `<div class="success-panel"><svg class="success-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="success-circle" cx="26" cy="26" r="24" fill="none"/><path class="success-tick" d="M14 27l8 8 16-17" fill="none"/></svg><h3 tabindex="-1">Data pré-reservada</h3><p class="success-code">${V.icon('receipt')}<span>Código <strong>${code}</strong></span></p>${summaryRowsHtml(selection, result)}<p class="portal-note">${V.icon('mail')}<span>Próximo passo: a equipe envia o contrato. A data fica confirmada com o contrato assinado; o saldo segue o contrato.</span></p><div class="checkout-actions"><button type="button" class="btn btn-primary" data-close-portal>${V.icon('check')}<span>Concluir</span></button>${V.whatsappAltHtml()}</div></div>`;
  }

  function openEventBooking(params) {
    const dialog = V.openPortalDialog('Reservar data do evento');
    const selection = { offerId: params?.offerId ?? V.eventOffers[0].id, date: params?.date ?? null, guests: params?.guests ?? 50 };
    let result = evaluate(selection);

    function showSelection() {
      const body = dialog.show(selectionStepHtml(selection));
      const form = body.querySelector('[data-event-form]');
      const refresh = () => {
        Object.assign(selection, readSelection(form));
        result = evaluate(selection);
        renderStatus(form, result);
      };
      form.addEventListener('input', refresh);
      form.addEventListener('change', refresh);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (result.ok) showContact();
      });
      refresh();
    }

    function showContact() {
      const body = dialog.show(contactStepHtml());
      const form = body.querySelector('[data-contact-form]');
      F().bindPhoneMask(form);
      body.querySelector('[data-back]').addEventListener('click', showSelection);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const values = { name: form.elements.name.value, phone: form.elements.phone.value, email: form.elements.email.value };
        const errors = F().contactErrors(values);
        if (!values.email) errors.portalEmail = 'Informe o e-mail para receber o contrato.';
        if (F().showFieldErrors(form, errors)) showPix();
      });
    }

    function showPix() {
      const body = dialog.show(`<h3 tabindex="-1" class="step-title">Sinal por Pix</h3>${summaryRowsHtml(selection, result)}<p class="portal-note">${V.icon('clock')}<span>${CONTRACT_NOTE}</span></p><div data-pix></div>`);
      const pix = V.createPixPanel({ amount: result.deposit, seedText: `${selection.offerId}${V.toISO(selection.date)}`, remainingSeconds: HOLD_SECONDS, holdLabel: 'Data segurada por', onPay: showSuccess });
      body.querySelector('[data-pix]').append(pix.element);
      dialog.onClose(pix.dispose);
    }

    function showSuccess() {
      reservationCounter += 1;
      dialog.show(successHtml(selection, result, `E-0${reservationCounter}`));
    }

    showSelection();
  }

  V.openEventBooking = openEventBooking;
  V.evaluateEventSelection = evaluate;
  V.EVENT_CONTRACT_NOTE = CONTRACT_NOTE;
}(window));
