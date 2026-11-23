// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const WHATSAPP_LABEL = 'Prefere pelo WhatsApp?';

  function whatsappAltHtml() {
    return `<a class="icon-button wa-alt" href="whatsapp.html" aria-label="${WHATSAPP_LABEL}" data-tip="${WHATSAPP_LABEL} Fale com a equipe">${V.icon('whatsapp')}</a>`;
  }

  function offerPrimaryAction(offer) {
    if (offer.bookUnitId) return { label: 'Reservar', icon: 'calendar', attributes: `data-pick-unit="${offer.bookUnitId}"` };
    if (offer.kind === 'event') return { label: 'Reservar data', icon: 'calendar', attributes: `data-book-event="${offer.id}"` };
    if (offer.kind === 'restaurant') return { label: 'Reservar mesa', icon: 'utensils', attributes: 'data-chat-open' };
    return { label: 'Pedir orçamento', icon: 'edit', attributes: `data-request-quote="${offer.id}"` };
  }

  function primaryActionButtonHtml(offer, extraClass) {
    const action = offerPrimaryAction(offer);
    return `<button type="button" class="btn btn-primary${extraClass ? ` ${extraClass}` : ''}" ${action.attributes}>${V.icon(action.icon)}<span>${action.label}</span></button>`;
  }

  function openPortalDialog(title) {
    const opener = document.activeElement;
    const scrim = document.createElement('div');
    scrim.className = 'checkout-scrim';
    scrim.innerHTML = `<div class="checkout portal-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle"><header class="checkout-head"><h2 id="portalDialogTitle">${V.escapeHtml(title)}</h2><button type="button" class="icon-button" data-close-portal aria-label="Fechar">${V.icon('x')}</button></header><div class="checkout-body"></div></div>`;
    document.body.append(scrim);
    V.lockScroll();
    const dialog = scrim.querySelector('.checkout');
    const releaseTrap = V.trapFocus(dialog);
    const disposers = [];

    function close() {
      disposers.forEach((dispose) => dispose());
      releaseTrap();
      scrim.remove();
      V.unlockScroll();
      document.removeEventListener('keydown', handleEscape);
      if (opener?.focus) opener.focus();
    }

    function handleEscape(event) {
      if (event.key === 'Escape') close();
    }

    function show(html) {
      const body = dialog.querySelector('.checkout-body');
      body.innerHTML = `<div class="checkout-stage">${html}</div>`;
      body.scrollTop = 0;
      const heading = body.querySelector('h3');
      if (heading) heading.focus();
      return body;
    }

    scrim.addEventListener('click', (event) => {
      if (event.target === scrim || event.target.closest('[data-close-portal]')) close();
    });
    document.addEventListener('keydown', handleEscape);
    return { show, close, onClose: (dispose) => disposers.push(dispose) };
  }

  function fieldHtml(params) {
    const { id, label, icon, control, hint } = params;
    return `<div class="form-field"><label for="${id}">${V.icon(icon)}${label}${hint ? `<em>${hint}</em>` : ''}</label>${control}<span class="field-error" id="${id}Error" role="alert"></span></div>`;
  }

  function showFieldErrors(form, errors) {
    form.querySelectorAll('.field-error').forEach((node) => { node.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((node) => node.removeAttribute('aria-invalid'));
    Object.entries(errors).forEach(([id, message]) => {
      form.querySelector(`#${id}Error`).textContent = message;
      form.querySelector(`#${id}`).setAttribute('aria-invalid', 'true');
    });
    const first = Object.keys(errors)[0];
    if (first) form.querySelector(`#${first}`).focus();
    return !first;
  }

  function contactErrors(values) {
    const errors = {};
    if (values.name.trim().length < 3) errors.portalName = 'Informe seu nome.';
    if (values.phone.replace(/\D/g, '').length < 10) errors.portalPhone = 'Informe um WhatsApp com DDD.';
    if (values.email && !/^\S+@\S+\.\S+$/.test(values.email)) errors.portalEmail = 'E-mail inválido.';
    return errors;
  }

  function contactFieldsHtml(emailHint) {
    return `${fieldHtml({ id: 'portalName', label: 'Nome', icon: 'user', control: '<input id="portalName" name="name" autocomplete="name" aria-describedby="portalNameError">' })}${fieldHtml({ id: 'portalPhone', label: 'WhatsApp', icon: 'phone', control: '<input id="portalPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel" aria-describedby="portalPhoneError">' })}${fieldHtml({ id: 'portalEmail', label: 'E-mail', icon: 'mail', hint: emailHint, control: '<input id="portalEmail" name="email" type="email" autocomplete="email" aria-describedby="portalEmailError">' })}`;
  }

  function bindPhoneMask(form) {
    form.querySelector('#portalPhone').addEventListener('input', (event) => { event.target.value = V.formatPhone(event.target.value); });
    form.addEventListener('input', (event) => {
      const error = event.target.id ? form.querySelector(`#${event.target.id}Error`) : null;
      if (error) error.textContent = '';
      event.target.removeAttribute('aria-invalid');
    });
  }

  V.whatsappAltHtml = whatsappAltHtml;
  V.offerPrimaryAction = offerPrimaryAction;
  V.primaryActionButtonHtml = primaryActionButtonHtml;
  V.openPortalDialog = openPortalDialog;
  V.portalForm = { fieldHtml, showFieldErrors, contactErrors, contactFieldsHtml, bindPhoneMask };
}(window));
