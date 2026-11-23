// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const PIX_ID = 'pix';

  function listedMethods() {
    return V.ALL_PAYMENT_METHODS.filter((method) => method.id !== 'cash');
  }

  function pixTermsHtml() {
    return V.PIX_TERMS.map((term) => `<li>${V.icon(term.icon)}<span>${V.escapeHtml(term.label)}</span></li>`).join('');
  }

  function otherMethodsHtml() {
    return listedMethods().filter((method) => method.id !== PIX_ID).map((method) => `<li><span class="pay-method-icon">${V.icon(method.icon)}</span><span class="pay-method-text"><strong>${V.escapeHtml(method.label)}${V.pendingBadgeHtml(method)}</strong><small>${V.escapeHtml(method.hint)}</small></span></li>`).join('');
  }

  function fullHtml() {
    const pix = V.findPaymentMethod(PIX_ID);
    return `<div class="pay-info"><article class="pay-pix"><h3>${V.icon(pix.icon)}${V.escapeHtml(pix.label)}<span class="confirmed-badge">${V.icon('check')}confirmado</span></h3><ul class="pay-terms">${pixTermsHtml()}</ul></article><article class="pay-others"><h3>${V.icon('wallet')}Outras formas</h3><ul class="pay-methods">${otherMethodsHtml()}</ul></article></div>`;
  }

  function compactHtml() {
    const items = listedMethods().map((method) => `<li>${V.icon(method.icon)}<span>${V.escapeHtml(method.label)}</span>${V.pendingBadgeHtml(method)}</li>`).join('');
    return `<div class="pay-compact"><h3>${V.icon('wallet')}Formas de pagamento</h3><ul>${items}</ul><p>${V.icon('qr')}Pix: sinal de 30% a 50% garante a data; saldo até 7 dias úteis antes.</p></div>`;
  }

  V.paymentInfoHtml = (variant) => (variant === 'compact' ? compactHtml() : fullHtml());
}(window));
