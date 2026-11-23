// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const B = () => V.cardBrands;
  const MIN_NAME_LENGTH = 3;

  function readState(form) {
    const digits = B().onlyDigits(form.querySelector('#cardNumber').value);
    return {
      digits,
      brand: B().detectBrand(digits),
      name: form.querySelector('#cardName').value.trim(),
      expiry: form.querySelector('#cardExpiry').value,
      cvv: form.querySelector('#cardCvv').value,
      cpf: form.querySelector('#cardCpf').value
    };
  }

  function expiryError(expiry) {
    const match = /^(\d{2})\/(\d{2})$/.exec(expiry);
    if (!match) return 'Use o formato MM/AA.';
    if (Number(match[1]) < 1 || Number(match[1]) > 12) return 'Mês inválido.';
    return B().isExpiryValid(expiry) ? '' : 'Cartão vencido.';
  }

  function validate(state) {
    const errors = {};
    if (state.digits.length !== B().maxLength(state.brand) || !B().passesLuhn(state.digits)) errors.cardNumber = 'Número do cartão inválido.';
    if (state.name.length < MIN_NAME_LENGTH) errors.cardName = 'Informe o nome como está no cartão.';
    const expiry = expiryError(state.expiry);
    if (expiry) errors.cardExpiry = expiry;
    if (state.cvv.length !== state.brand.cvvLength) errors.cardCvv = `O CVV tem ${state.brand.cvvLength} números.`;
    if (!B().isCpfValid(state.cpf)) errors.cardCpf = 'CPF inválido.';
    return errors;
  }

  function paintErrors(form, errors, fieldIds) {
    fieldIds.forEach((id) => {
      const input = form.querySelector(`#${id}`);
      form.querySelector(`#${id}Error`).textContent = errors[id] ?? '';
      input.setAttribute('aria-invalid', String(Boolean(errors[id])));
    });
  }

  function paintBrand(panel, form, state) {
    const badge = B().brandBadgeSvg(state.brand);
    panel.querySelector('[data-number-brand]').innerHTML = badge;
    panel.querySelector('[data-preview-brand]').innerHTML = badge;
    panel.querySelectorAll('.brand-row li').forEach((item) => item.classList.toggle('is-active', item.dataset.brand === state.brand.id));
    panel.querySelector('.brand-row').classList.toggle('has-brand', state.brand.id !== 'generic');
    const cvv = form.querySelector('#cardCvv');
    cvv.maxLength = state.brand.cvvLength;
    const help = panel.querySelector('[data-cvv-help]');
    help.dataset.tip = state.brand.id === 'amex' ? 'Os 4 números na frente do cartão' : 'Os 3 números no verso do cartão';
  }

  function paintPreview(panel, state) {
    const padded = B().formatCardNumber(state.digits.padEnd(B().maxLength(state.brand), '•'), state.brand);
    panel.querySelector('[data-preview-number]').textContent = padded;
    panel.querySelector('[data-preview-name]').textContent = state.name.toUpperCase() || 'NOME NO CARTÃO';
    panel.querySelector('[data-preview-expiry]').textContent = state.expiry || 'MM/AA';
    panel.querySelector('[data-preview-cvv]').textContent = state.cvv.padEnd(state.brand.cvvLength, '•');
  }

  function bindMasks(form, refresh) {
    const number = form.querySelector('#cardNumber');
    number.addEventListener('input', () => {
      const digits = B().onlyDigits(number.value);
      const brand = B().detectBrand(digits);
      number.value = B().formatCardNumber(digits.slice(0, B().maxLength(brand)), brand);
      refresh();
    });
    form.querySelector('#cardName').addEventListener('input', (event) => { event.target.value = event.target.value.toUpperCase(); refresh(); });
    form.querySelector('#cardExpiry').addEventListener('input', (event) => { event.target.value = B().formatExpiry(event.target.value); refresh(); });
    form.querySelector('#cardCvv').addEventListener('input', (event) => { event.target.value = B().onlyDigits(event.target.value).slice(0, event.target.maxLength); refresh(); });
    form.querySelector('#cardCpf').addEventListener('input', (event) => { event.target.value = B().formatCpf(event.target.value); refresh(); });
  }

  function createCardPanel(params) {
    const { amount, kind, guest, onPay } = params;
    const panel = document.createElement('div');
    panel.className = 'pay-panel card-panel';
    panel.innerHTML = V.cardFormMarkup.formHtml({ amount, kind });
    const form = panel.querySelector('form');
    const feedback = panel.querySelector('[data-card-feedback]');
    const payButton = panel.querySelector('.card-pay');
    const touched = new Set();
    let timer = 0;

    function refresh() {
      const state = readState(form);
      const errors = validate(state);
      paintBrand(panel, form, state);
      paintPreview(panel, state);
      paintErrors(form, errors, [...touched]);
      payButton.disabled = Object.keys(errors).length > 0;
    }

    bindMasks(form, refresh);
    form.addEventListener('focusout', (event) => { if (event.target.id && event.target.id !== 'cardOwnerSelf') touched.add(event.target.id); refresh(); });
    form.querySelector('#cardCvv').addEventListener('focus', () => panel.querySelector('.card-preview').classList.add('is-flipped'));
    form.querySelector('#cardCvv').addEventListener('blur', () => panel.querySelector('.card-preview').classList.remove('is-flipped'));
    form.querySelector('#cardOwnerSelf').addEventListener('change', (event) => {
      if (!event.target.checked) return;
      if (guest?.name && !form.querySelector('#cardName').value) form.querySelector('#cardName').value = guest.name.toUpperCase();
      if (guest?.cpf) form.querySelector('#cardCpf').value = B().formatCpf(guest.cpf);
      refresh();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const state = readState(form);
      const errors = validate(state);
      ['cardNumber', 'cardName', 'cardExpiry', 'cardCvv', 'cardCpf'].forEach((id) => touched.add(id));
      paintErrors(form, errors, [...touched]);
      if (Object.keys(errors).length) return;
      payButton.disabled = true;
      feedback.className = 'card-feedback';
      feedback.textContent = 'Processando pagamento…';
      timer = setTimeout(() => {
        if (state.digits.endsWith(V.CARD_DECLINED_SUFFIX)) {
          feedback.className = 'card-feedback is-error';
          feedback.textContent = 'Cartão recusado — tente outro cartão ou pague por Pix.';
          payButton.disabled = false;
          return;
        }
        feedback.className = 'card-feedback is-ok';
        feedback.textContent = 'Pagamento aprovado';
        const installments = Number(form.querySelector('#cardInstallments')?.value ?? 1);
        timer = setTimeout(() => onPay({ installments }), 400);
      }, V.CARD_APPROVAL_DELAY_MS);
    });
    refresh();
    return { element: panel, dispose: () => clearTimeout(timer) };
  }

  V.createCardPanel = createCardPanel;
}(window));
