// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const STEPS = [
    { icon: 'receipt', label: 'Resumo' },
    { icon: 'user', label: 'Dados' },
    { icon: 'wallet', label: 'Pagamento' },
    { icon: 'check-circle', label: 'Pronto' }
  ];
  let reservationCounter = 1075;

  function priceRow(label, value, className) {
    return `<div${className ? ` class="${className}"` : ''}><dt>${label}</dt><dd>${value}</dd></div>`;
  }

  function buildSummaryHtml(booking, stay) {
    const unit = V.findUnit(booking.unitId);
    const checkIn = V.parseISO(booking.checkInISO);
    const checkOut = V.parseISO(booking.checkOutISO);
    const baseLabel = stay.packageLabel ?? `${V.pluralize(stay.nights, 'noite', 'noites')} × ${V.formatBRL(unit.price)}`;
    const rows = [priceRow(baseLabel, V.formatBRL(stay.base))];
    if (stay.weekendNights > 0) rows.push(priceRow(`Fim de semana e feriado +20% (${V.pluralize(stay.weekendNights, 'noite', 'noites')})`, V.formatBRL(stay.surcharge)));
    rows.push(priceRow('Total', V.formatBRL(stay.total), 'is-total'));
    return `<div class="summary-unit"><img src="${V.unitPhoto(unit.id)}" alt="${V.escapeHtml(V.unitPhotoAlt(unit.id))}" width="120" height="120"><div><h3 tabindex="-1">${V.escapeHtml(unit.name)}</h3><p>${V.icon('calendar')}${V.formatRangeLabel(checkIn, checkOut)}</p><p>${V.icon('users')}${V.formatGuestsLabel(booking.adults, booking.children)}</p></div></div><dl class="price-list">${rows.join('')}</dl>${buildAcceptedMethodsHtml()}<div class="checkout-actions"><button type="button" class="btn btn-primary" data-next>Continuar${V.icon('arrow-right')}</button></div>`;
  }

  function buildAcceptedMethodsHtml() {
    const items = V.PAYMENT_METHODS.map((method) => `<li>${V.icon(method.icon)}<span>${method.short}</span>${V.pendingBadgeHtml(method)}</li>`).join('');
    return `<ul class="accepted-methods" aria-label="Formas de pagamento">${items}</ul>`;
  }

  function buildPlanPickerHtml(params) {
    const { booking, stay, plan } = params;
    if (!V.canPayDeposit(booking.checkInISO)) return `<p class="plan-note">${V.icon('clock')}A entrada é em menos de 7 dias úteis: o pagamento é do valor total, <strong>${V.formatBRL(stay.total)}</strong>.</p>`;
    const due = V.formatWeekdayDate(V.balanceDueDate(booking.checkInISO));
    const options = [[V.PAYMENT_PLANS.DEPOSIT, 'Pagar o sinal agora', stay.deposit, `Saldo de ${V.formatBRL(stay.total - stay.deposit)} até ${due}`], [V.PAYMENT_PLANS.TOTAL, 'Pagar o total', stay.total, 'Nada a pagar depois']];
    const items = options.map(([id, label, amount, hint]) => `<label class="plan-option"><input type="radio" name="paymentPlan" value="${id}"${id === plan ? ' checked' : ''}><span><strong>${label}</strong><b>${V.formatBRL(amount)}</b><small>${hint}</small></span></label>`).join('');
    return `<fieldset class="plan-picker"><legend class="plan-legend">Quanto quer pagar agora?</legend>${items}</fieldset>`;
  }

  function buildMethodPickerHtml(booking, selectedId) {
    const items = V.PAYMENT_METHODS.map((method) => {
      const isAvailable = V.isPaymentMethodAvailable(method.id, booking.checkInISO);
      const hint = isAvailable ? method.hint : V.paymentUnavailableReason(method.id);
      const checked = method.id === selectedId ? ' checked' : '';
      return `<label class="method-option${isAvailable ? '' : ' is-disabled'}"><input type="radio" name="paymentMethod" value="${method.id}"${checked}${isAvailable ? '' : ' disabled'}>${V.icon(method.icon)}<span><strong>${method.label}${V.pendingBadgeHtml(method)}</strong><small>${hint}</small></span></label>`;
    }).join('');
    return `<h3 tabindex="-1" class="step-title">Como prefere pagar?</h3>${buildPlanPickerHtml({ booking, stay: booking.stay, plan: booking.plan })}<fieldset class="method-picker"><legend class="visually-hidden">Forma de pagamento</legend>${items}</fieldset><div class="method-panel" aria-live="polite"></div>`;
  }

  function validateGuest(values) {
    const errors = {};
    if (values.name.trim().length < 3) errors.name = 'Informe seu nome completo.';
    const phoneDigits = values.phone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 11) errors.phone = 'Informe o WhatsApp com DDD.';
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = 'Esse e-mail parece incompleto.';
    return errors;
  }

  function fieldHtml(id, label, iconName, control, hint) {
    return `<div class="form-field"><label for="${id}">${V.icon(iconName)}${label}${hint ? `<em>${hint}</em>` : ''}</label>${control}<span class="field-error" id="${id}Error" role="alert"></span></div>`;
  }

  function buildGuestFormHtml(guest) {
    const name = '<input id="guestName" name="name" autocomplete="name" aria-describedby="guestNameError">';
    const phone = '<input id="guestPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(35) 9 9999-9999" aria-describedby="guestPhoneError">';
    const email = '<input id="guestEmail" name="email" type="email" autocomplete="email" aria-describedby="guestEmailError">';
    const notes = '<textarea id="guestNotes" name="notes" rows="2" maxlength="200" aria-describedby="guestNotesError"></textarea>';
    return `<h3 tabindex="-1" class="step-title">Seus dados</h3><form class="guest-form" novalidate>${fieldHtml('guestName', 'Nome', 'user', name)}${fieldHtml('guestPhone', 'WhatsApp', 'phone', phone)}${fieldHtml('guestEmail', 'E-mail', 'mail', email, 'opcional')}${fieldHtml('guestNotes', 'Observações', 'message', notes, 'opcional')}<div class="checkout-actions"><button type="button" class="btn btn-ghost" data-back>${V.icon('arrow-left')}Voltar</button><button type="submit" class="btn btn-primary">Ir para o pagamento${V.icon('arrow-right')}</button></div></form>`;
  }

  function openCheckout(booking) {
    const stay = booking.packageStay ?? V.calculateStay(booking.unitId, booking.checkInISO, booking.checkOutISO);
    const opener = document.activeElement;
    const scrim = document.createElement('div');
    scrim.className = 'checkout-scrim';
    scrim.innerHTML = `<div class="checkout" role="dialog" aria-modal="true" aria-labelledby="checkoutTitle"><header class="checkout-head"><h2 id="checkoutTitle">Reservar</h2><button type="button" class="icon-button" data-close-checkout aria-label="Fechar reserva">${V.icon('x')}</button></header><ol class="progress" aria-label="Etapas da reserva">${STEPS.map((step, index) => `<li data-step-index="${index + 1}">${V.icon(step.icon)}<span>${step.label}</span></li>`).join('')}</ol><div class="checkout-body" aria-live="polite"></div></div>`;
    document.body.append(scrim);
    V.lockScroll();
    const dialog = scrim.querySelector('.checkout');
    const body = scrim.querySelector('.checkout-body');
    const releaseTrap = V.trapFocus(dialog);
    let disposePix = null;
    const guest = { name: '', phone: '', email: '', notes: '', ...(booking.guest ?? {}) };
    const payment = { plan: V.canPayDeposit(booking.checkInISO) ? V.PAYMENT_PLANS.DEPOSIT : V.PAYMENT_PLANS.TOTAL };

    function close() {
      if (disposePix) disposePix();
      releaseTrap();
      scrim.remove();
      V.unlockScroll();
      document.removeEventListener('keydown', handleEscape);
      if (opener && opener.focus) opener.focus();
    }

    function handleEscape(event) {
      if (event.key === 'Escape') close();
    }

    function markProgress(step) {
      dialog.querySelectorAll('.progress li').forEach((item) => {
        const index = Number(item.dataset.stepIndex);
        item.classList.toggle('is-current', index === step);
        item.classList.toggle('is-done', index < step);
        if (index === step) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
    }

    function show(step, content) {
      if (disposePix) disposePix();
      disposePix = null;
      markProgress(step);
      body.textContent = '';
      const stage = document.createElement('div');
      stage.className = 'checkout-stage';
      if (typeof content === 'string') stage.innerHTML = content;
      else stage.append(content);
      body.append(stage);
      const heading = stage.querySelector('h3');
      if (heading) heading.focus({ preventScroll: true });
      body.scrollTop = 0;
    }

    function showSummary() {
      show(1, buildSummaryHtml(booking, stay));
      body.querySelector('[data-next]').addEventListener('click', showGuestForm);
    }

    function showGuestForm() {
      show(2, buildGuestFormHtml(guest));
      const form = body.querySelector('form');
      ['name', 'phone', 'email', 'notes'].forEach((key) => { form.elements[key].value = guest[key]; });
      form.elements.phone.addEventListener('input', (event) => { event.target.value = V.formatPhone(event.target.value); });
      body.querySelector('[data-back]').addEventListener('click', showSummary);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const values = Object.fromEntries(['name', 'phone', 'email', 'notes'].map((key) => [key, form.elements[key].value]));
        const errors = validateGuest(values);
        ['name', 'phone', 'email'].forEach((key) => {
          const field = form.elements[key];
          const message = errors[key] ?? '';
          form.querySelector(`#${field.id}Error`).textContent = message;
          field.setAttribute('aria-invalid', String(Boolean(message)));
        });
        const firstInvalid = Object.keys(errors)[0];
        if (firstInvalid) return form.elements[firstInvalid].focus();
        Object.assign(guest, values);
        showPayment('pix');
      });
    }

    function createMethodPanel(methodId) {
      const charge = V.chargeFor({ stay, plan: payment.plan });
      const handlePay = (details) => showSuccess({ methodId, charge, installments: details?.installments ?? 1 });
      if (methodId === 'card' || methodId === 'debit') return V.createCardPanel({ amount: charge.amount, kind: methodId === 'card' ? 'credit' : 'debit', guest, onPay: handlePay });
      if (methodId === 'boleto') return V.createBoletoPanel({ total: charge.amount, amountLabel: charge.label, onPay: handlePay });
      if (methodId === 'transfer') return V.createTransferPanel({ amount: charge.amount, amountLabel: charge.label, onPay: handlePay });
      return V.createPixPanel({ amount: charge.amount, amountLabel: charge.label, seedText: `${booking.unitId}${booking.checkInISO}`, remainingSeconds: booking.remainingSeconds, onPay: () => handlePay() });
    }

    function showPayment(methodId) {
      show(3, buildMethodPickerHtml({ ...booking, stay, plan: payment.plan }, methodId));
      const target = body.querySelector('.method-panel');
      const render = (selectedId) => {
        if (disposePix) disposePix();
        const panel = createMethodPanel(selectedId);
        target.textContent = '';
        target.append(panel.element);
        disposePix = panel.dispose;
      };
      body.querySelectorAll('input[name="paymentMethod"]').forEach((input) => input.addEventListener('change', () => render(input.value)));
      body.querySelectorAll('input[name="paymentPlan"]').forEach((input) => input.addEventListener('change', () => {
        payment.plan = input.value;
        render(body.querySelector('input[name="paymentMethod"]:checked')?.value ?? methodId);
      }));
      render(methodId);
    }

    function showSuccess(payment) {
      const unit = V.findUnit(booking.unitId);
      reservationCounter += 1;
      const reservationCode = booking.existingCode ?? `R-${reservationCounter}`;
      if (booking.onPaid) booking.onPaid(reservationCode);
      else V.saveNewReservation({ code: reservationCode, unitId: booking.unitId, checkInISO: booking.checkInISO, checkOutISO: booking.checkOutISO, adults: booking.adults, children: booking.children, guestName: guest.name, paymentMethod: payment.methodId });
      const calendarHtml = V.calendarMenuHtml?.(V.stayCalendarEvent({ code: reservationCode, unitId: booking.unitId, checkInISO: booking.checkInISO, checkOutISO: booking.checkOutISO, adults: booking.adults, children: booking.children }));
      const panel = V.createSuccessPanel({
        title: payment.methodId === 'transfer' ? 'Comprovante enviado: a equipe confere em até 24 h' : undefined,
        reservationCode,
        calendarHtml,
        unitId: booking.unitId,
        rows: [['Unidade', unit.name], ['Período', V.formatRangeLabel(V.parseISO(booking.checkInISO), V.parseISO(booking.checkOutISO))], ['Pago com', V.describePayment(payment.methodId, payment.installments)], ['Pagamento', payment.charge.label], ['Valor pago', V.formatBRL(payment.charge.amount)], ['Saldo', V.describeBalance(payment.charge, booking.checkInISO)]]
      });
      show(4, panel);
      panel.querySelector('[data-close-checkout]').addEventListener('click', close);
    }

    scrim.addEventListener('click', (event) => {
      if (event.target === scrim || event.target.closest('[data-close-checkout]')) close();
    });
    document.addEventListener('keydown', handleEscape);
    if (booking.startStep === 3) showPayment('pix');
    else showSummary();
  }

  V.openCheckout = openCheckout;
}(window));
