// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const F = () => V.portalForm;
  let requestCounter = 500;

  function quoteFormHtml(offer, prefill) {
    const minDate = V.toISO(V.addDays(V.today, 1));
    const dateControl = (id, value) => `<input id="${id}" name="${id}" type="date" min="${minDate}" value="${value ?? ''}">`;
    const fields = [
      `<div class="quote-dates">${F().fieldHtml({ id: 'quoteStart', label: 'Data', icon: 'calendar', control: dateControl('quoteStart', prefill.checkInISO) })}${F().fieldHtml({ id: 'quoteEnd', label: 'Até', icon: 'calendar', hint: 'opcional', control: dateControl('quoteEnd', prefill.checkOutISO) })}</div>`,
      F().fieldHtml({ id: 'quotePeople', label: 'Pessoas', icon: 'users', control: `<input id="quotePeople" name="people" type="number" inputmode="numeric" min="1" value="${prefill.guests ?? 2}">` }),
      F().contactFieldsHtml('opcional'),
      F().fieldHtml({ id: 'quoteMessage', label: 'Mensagem', icon: 'message', hint: 'opcional', control: '<textarea id="quoteMessage" name="message" rows="3" maxlength="400"></textarea>' })
    ].join('');
    return `<h3 tabindex="-1" class="step-title">${V.escapeHtml(offer.title)}</h3><p class="portal-note">${V.icon('edit')}<span>Conte quando e para quantas pessoas: a equipe responde com o valor pelo contato que você deixar.</span></p><form class="guest-form" data-quote-form novalidate>${fields}<div class="checkout-actions">${V.whatsappAltHtml()}<button type="submit" class="btn btn-primary">${V.icon('check')}<span>Enviar pedido</span></button></div></form>`;
  }

  function quoteErrors(form) {
    const values = { name: form.elements.name.value, phone: form.elements.phone.value, email: form.elements.email.value };
    const errors = F().contactErrors(values);
    const start = form.elements.quoteStart.value;
    const end = form.elements.quoteEnd.value;
    if (!start) errors.quoteStart = 'Escolha a data.';
    if (start && end && end <= start) errors.quoteEnd = 'A data final precisa ser depois da inicial.';
    if (!(Number(form.elements.people.value) >= 1)) errors.quotePeople = 'Informe quantas pessoas.';
    return errors;
  }

  function successHtml(offer, code) {
    return `<div class="success-panel"><svg class="success-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="success-circle" cx="26" cy="26" r="24" fill="none"/><path class="success-tick" d="M14 27l8 8 16-17" fill="none"/></svg><h3 tabindex="-1">Recebemos seu pedido</h3><p class="success-code">${V.icon('receipt')}<span>Protocolo <strong>${code}</strong></span></p><p class="portal-note">${V.icon('message')}<span>Pedido de orçamento para <strong>${V.escapeHtml(offer.title)}</strong>. A equipe responde pelo contato que você deixou.</span></p><div class="checkout-actions"><button type="button" class="btn btn-primary" data-close-portal>${V.icon('check')}<span>Concluir</span></button>${V.whatsappAltHtml()}</div></div>`;
  }

  function openQuoteRequest(params) {
    const offer = V.findOffer(params.offerId);
    const dialog = V.openPortalDialog('Pedir orçamento');
    const body = dialog.show(quoteFormHtml(offer, params));
    const form = body.querySelector('[data-quote-form]');
    F().bindPhoneMask(form);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!F().showFieldErrors(form, quoteErrors(form))) return;
      requestCounter += 1;
      dialog.show(successHtml(offer, `O-0${requestCounter}`));
    });
  }

  V.openQuoteRequest = openQuoteRequest;
}(window));
