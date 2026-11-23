// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const HOLD_SECONDS = 2 * 60 * 60;
  const STORAGE_KEY = 'veinha.newReservations';

  function formatCountdown(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }

  function copyText(text, button) {
    const markCopied = () => {
      button.innerHTML = `${V.icon('check')}<span>Código copiado</span>`;
      setTimeout(() => { button.innerHTML = `${V.icon('copy')}<span>Copiar código</span>`; }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied, markCopied);
      return;
    }
    markCopied();
  }

  function createPixPanel(params) {
    const { amount, seedText, remainingSeconds, onPay, holdLabel } = params;
    const code = V.buildPixCode(amount);
    const panel = document.createElement('div');
    panel.className = 'pix-panel';
    panel.innerHTML = `<div class="pix-hold">${V.icon('clock')}<span>${V.escapeHtml(holdLabel ?? 'Unidade segurada por')} <strong data-countdown></strong></span></div><div class="pix-qr-wrap" data-qr></div><p class="pix-amount">Sinal de 30% <strong>${V.formatBRL(amount)}</strong></p><p class="pix-label">${V.icon('qr')}Pix copia e cola</p><code class="pix-code">${V.escapeHtml(code)}</code><button type="button" class="btn btn-ghost pix-copy">${V.icon('copy')}<span>Copiar código</span></button><button type="button" class="btn btn-primary pix-pay">${V.icon('check-circle')}<span>Simular pagamento</span></button><p class="pix-demo">Demonstração: nenhum pagamento real é feito.</p>`;
    panel.querySelector('[data-qr]').append(V.createPixQr(seedText));
    panel.querySelector('.pix-copy').addEventListener('click', (event) => copyText(code, event.currentTarget));
    panel.querySelector('.pix-pay').addEventListener('click', onPay);
    const countdown = panel.querySelector('[data-countdown]');
    let remaining = remainingSeconds ?? HOLD_SECONDS;
    countdown.textContent = formatCountdown(remaining);
    const timer = setInterval(() => {
      remaining = Math.max(0, remaining - 1);
      countdown.textContent = formatCountdown(remaining);
    }, 1000);
    return { element: panel, dispose: () => clearInterval(timer) };
  }

  function createBoletoPanel(params) {
    const { total, onPay } = params;
    const line = V.buildBoletoLine(total);
    const panel = document.createElement('div');
    panel.className = 'pay-panel boleto-panel';
    panel.innerHTML = `<div class="pix-hold">${V.icon('calendar')}<span>Vence em <strong>${V.formatWeekdayDate(V.boletoDueDate())}</strong></span></div><p class="pix-amount">Total <strong>${V.formatBRL(total)}</strong></p><p class="pix-label">${V.icon('barcode')}Linha digitável</p><code class="pix-code">${V.escapeHtml(line)}</code><button type="button" class="btn btn-ghost pix-copy">${V.icon('copy')}<span>Copiar código</span></button><p class="pay-secure">${V.icon('clock')}A unidade fica segurada até o vencimento. O boleto leva até 2 dias úteis para compensar.</p><button type="button" class="btn btn-primary pix-pay">${V.icon('check-circle')}<span>Simular pagamento</span></button><p class="pix-demo">Demonstração: nenhum pagamento real é feito.</p>`;
    panel.querySelector('.pix-copy').addEventListener('click', (event) => copyText(line, event.currentTarget));
    panel.querySelector('.pix-pay').addEventListener('click', () => onPay({}));
    return { element: panel, dispose: () => {} };
  }

  function createSuccessPanel(params) {
    const { reservationCode, rows, calendarHtml, unitId } = params;
    const terms = V.stayTermsFor(unitId);
    const panel = document.createElement('div');
    panel.className = 'success-panel';
    const list = rows.map(([term, value]) => `<div><dt>${V.escapeHtml(term)}</dt><dd>${V.escapeHtml(value)}</dd></div>`).join('');
    panel.innerHTML = `<svg class="success-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="success-circle" cx="26" cy="26" r="24" fill="none"/><path class="success-tick" d="M14 27l8 8 16-17" fill="none"/></svg><h3 tabindex="-1">Reserva confirmada</h3><p class="success-code">${V.icon('receipt')}<span>Código <strong>${V.escapeHtml(reservationCode)}</strong></span></p><dl class="price-list">${list}</dl><p class="success-note">${V.icon('clock')}${terms.shortCheckIn} · ${terms.shortCheckOut} · ${V.icon(terms.highlight.icon)}${terms.highlight.label}</p>${calendarHtml ?? ''}<div class="checkout-actions"><a class="btn btn-primary" href="conta.html">${V.icon('user')}<span>Ver minha reserva</span></a><button type="button" class="btn btn-ghost" data-close-checkout>Fechar</button></div>`;
    return panel;
  }

  function saveReservation(reservation) {
    try {
      const current = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify([reservation, ...current]));
    } catch (error) {
      return;
    }
  }

  V.createPixPanel = createPixPanel;
  V.createBoletoPanel = createBoletoPanel;
  V.createSuccessPanel = createSuccessPanel;
  V.saveNewReservation = saveReservation;
  V.NEW_RESERVATIONS_KEY = STORAGE_KEY;
}(window));
