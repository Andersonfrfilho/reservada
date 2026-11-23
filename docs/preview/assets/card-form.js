// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Preview only: nothing typed here is stored or sent anywhere. In the product these fields are the payment
// provider's tokenized inputs (Asaas / Efí / Mercado Pago), so the card number never reaches our API.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const B = () => V.cardBrands;
  const MAX_INSTALLMENTS = 6;
  const DECLINED_SUFFIX = '0002';
  const APPROVAL_DELAY_MS = 700;

  function field(params) {
    const { id, label, control, extra } = params;
    return `<div class="form-field card-field-${id}"><label for="${id}">${label}${extra ?? ''}</label>${control}<span class="field-error" id="${id}Error" role="alert"></span></div>`;
  }

  function brandRowHtml() {
    return `<ul class="brand-row" aria-label="Bandeiras aceitas">${B().CARD_BRANDS.map((brand) => `<li data-brand="${brand.id}">${B().brandBadgeSvg(brand)}<span class="visually-hidden">${brand.label}</span></li>`).join('')}</ul>`;
  }

  function installmentsHtml(amount) {
    const options = Array.from({ length: MAX_INSTALLMENTS }, (_, index) => {
      const count = index + 1;
      const value = Math.round((amount / count) * 100) / 100;
      return `<option value="${count}">${count === 1 ? `À vista · ${V.formatBRL(amount)}` : `${count}x de ${V.formatBRL(value)}`}</option>`;
    }).join('');
    const pending = V.pendingBadgeHtml({ isConfirmed: false });
    return field({ id: 'cardInstallments', label: `${V.icon('wallet')}Parcelas`, control: `<select id="cardInstallments" aria-describedby="cardInstallmentsNote">${options}</select><small class="card-note" id="cardInstallmentsNote">Condições de parcelamento a confirmar pelo sítio ${pending}</small>` });
  }

  function cardPreviewHtml() {
    return `<div class="card-preview" aria-hidden="true"><div class="card-face is-front"><span class="card-chip"></span><span class="card-brand" data-preview-brand>${V.icon('credit-card')}</span><span class="card-number" data-preview-number>•••• •••• •••• ••••</span><span class="card-meta"><span data-preview-name>NOME NO CARTÃO</span><span data-preview-expiry>MM/AA</span></span></div><div class="card-face is-back"><span class="card-stripe"></span><span class="card-cvv" data-preview-cvv>•••</span></div></div>`;
  }

  function formHtml(params) {
    const { amount, kind } = params;
    const titular = '<label class="card-owner"><input type="checkbox" id="cardOwnerSelf"> O titular sou eu</label>';
    const fields = [
      field({ id: 'cardNumber', label: `${V.icon('credit-card')}Número do cartão`, control: `<div class="card-number-wrap"><input id="cardNumber" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" aria-describedby="cardNumberError"><span class="card-number-brand" data-number-brand>${V.icon('credit-card')}</span></div>` }),
      field({ id: 'cardName', label: `${V.icon('user')}Nome impresso no cartão`, control: '<input id="cardName" autocomplete="cc-name" autocapitalize="characters" aria-describedby="cardNameError">' }),
      `<div class="card-row">${field({ id: 'cardExpiry', label: `${V.icon('calendar')}Validade`, control: '<input id="cardExpiry" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" maxlength="5" aria-describedby="cardExpiryError">' })}${field({ id: 'cardCvv', label: `${V.icon('lock')}CVV`, extra: '<span class="cvv-help" data-cvv-help data-tip="Os 3 números no verso do cartão" tabindex="0" aria-label="O que é o CVV">?</span>', control: '<input id="cardCvv" inputmode="numeric" autocomplete="cc-csc" maxlength="3" aria-describedby="cardCvvError">' })}</div>`,
      field({ id: 'cardCpf', label: `${V.icon('receipt')}CPF do titular`, extra: titular, control: '<input id="cardCpf" inputmode="numeric" placeholder="000.000.000-00" aria-describedby="cardCpfError">' }),
      kind === 'credit' ? installmentsHtml(amount) : ''
    ].join('');
    return `${brandRowHtml()}${cardPreviewHtml()}<form class="card-form" novalidate>${fields}<p class="pay-secure">${V.icon('lock')}Seus dados vão direto para o processador de pagamento; o sítio não guarda o número do cartão.</p><p class="card-feedback" data-card-feedback aria-live="polite"></p><button type="submit" class="btn btn-primary card-pay" disabled>${V.icon('lock')}<span>Pagar ${V.formatBRL(amount)}</span></button><p class="pix-demo">Demonstração: nada é salvo e nenhum pagamento real é feito.</p></form>`;
  }

  V.cardFormMarkup = { formHtml };
  V.CARD_DECLINED_SUFFIX = DECLINED_SUFFIX;
  V.CARD_APPROVAL_DELAY_MS = APPROVAL_DELAY_MS;
}(window));
