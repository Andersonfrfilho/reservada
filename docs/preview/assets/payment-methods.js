// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const MAX_INSTALLMENTS = 6;
  const BOLETO_MIN_DAYS_AHEAD = 7;
  const BOLETO_DUE_DAYS = 2;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const BALANCE_BUSINESS_DAYS = 7;
  const PAYMENT_PLANS = { DEPOSIT: 'deposit', TOTAL: 'total' };

  // Only Pix is confirmed by the client's document; every method with isConfirmed: false still needs the owner's OK before launch.
  const PAYMENT_METHODS = [
    { id: 'pix', icon: 'qr', label: 'Pix', short: 'Pix · sinal para garantir a data', hint: 'Sinal agora, confirmação na hora', isConfirmed: true },
    { id: 'card', icon: 'credit-card', label: 'Cartão de crédito', short: 'Cartão de crédito', hint: 'À vista ou parcelado, condições a confirmar', isConfirmed: false },
    { id: 'debit', icon: 'credit-card', label: 'Cartão de débito', short: 'Cartão de débito', hint: 'À vista, no cartão de débito', isConfirmed: false },
    { id: 'boleto', icon: 'barcode', label: 'Boleto', short: 'Boleto · à vista', hint: `Valor total, vence em ${BOLETO_DUE_DAYS} dias`, isConfirmed: false },
    { id: 'transfer', icon: 'refresh', label: 'Transferência', short: 'Transferência', hint: 'Sinal por TED, conferido pela equipe em até 24 h', isConfirmed: false }
  ];

  const DESK_PAYMENT_METHODS = [
    { id: 'cash', icon: 'wallet', label: 'Dinheiro', short: 'Dinheiro no balcão', hint: 'Recebido pela equipe no check-in', isConfirmed: false }
  ];
  const PIX_TERMS = [
    { icon: 'shield', label: 'Sinal de 30% a 50% garante a data' },
    { icon: 'calendar', label: 'Saldo até 7 dias úteis antes da chegada' },
    { icon: 'check-circle', label: 'Nada a pagar na entrada' },
    { icon: 'refresh', label: 'Caução devolvida por Pix' }
  ];

  function pendingBadgeHtml(method) {
    return method.isConfirmed ? '' : '<span class="pending-badge" title="Forma de pagamento ainda não confirmada pelo sítio">a confirmar</span>';
  }
  const ALL_PAYMENT_METHODS = [...PAYMENT_METHODS, ...DESK_PAYMENT_METHODS];

  const BOOKING_CHANNELS = [
    { id: 'WhatsApp', icon: 'message' },
    { id: 'Site', icon: 'compass' },
    { id: 'Instagram', icon: 'camera' },
    { id: 'Telefone', icon: 'phone' },
    { id: 'Balcão', icon: 'home' },
    { id: 'Equipe', icon: 'users' }
  ];

  function findChannel(channelId) {
    return BOOKING_CHANNELS.find((channel) => channel.id === channelId) ?? BOOKING_CHANNELS[0];
  }

  function findPaymentMethod(methodId) {
    return ALL_PAYMENT_METHODS.find((method) => method.id === methodId) ?? PAYMENT_METHODS[0];
  }

  function daysUntil(checkInISO) {
    return Math.round((V.parseISO(checkInISO) - V.today) / DAY_MS);
  }

  function isMethodAvailable(methodId, checkInISO) {
    if (methodId !== 'boleto') return true;
    return daysUntil(checkInISO) >= BOLETO_MIN_DAYS_AHEAD;
  }

  function unavailableReason(methodId) {
    return methodId === 'boleto' ? `Só para entradas com ${BOLETO_MIN_DAYS_AHEAD} dias ou mais de antecedência` : '';
  }

  function isBusinessDay(date) {
    const weekday = date.getDay();
    return weekday !== 0 && weekday !== 6 && !V.findHoliday(date);
  }

  function balanceDueDate(checkInISO) {
    let date = V.parseISO(checkInISO);
    let counted = 0;
    while (counted < BALANCE_BUSINESS_DAYS) {
      date = V.addDays(date, -1);
      if (isBusinessDay(date)) counted += 1;
    }
    return date;
  }

  function canPayDeposit(checkInISO) {
    return balanceDueDate(checkInISO) > V.today;
  }

  function planLabel(plan) {
    return plan === PAYMENT_PLANS.TOTAL ? 'Valor total' : 'Sinal de 30%';
  }

  function chargeFor(params) {
    const { stay, plan } = params;
    const amount = plan === PAYMENT_PLANS.TOTAL ? stay.total : stay.deposit;
    return { plan, amount, label: planLabel(plan), balance: Math.round((stay.total - amount) * 100) / 100 };
  }

  function describeBalance(charge, checkInISO) {
    return charge.balance > 0 ? `${V.formatBRL(charge.balance)} até ${V.formatWeekdayDate(balanceDueDate(checkInISO))}` : 'Nada a pagar';
  }

  function buildInstallments(total) {
    return Array.from({ length: MAX_INSTALLMENTS }, (_, index) => {
      const count = index + 1;
      const value = Math.round((total / count) * 100) / 100;
      return { count, value, label: count === 1 ? `À vista · ${V.formatBRL(total)}` : `${count}x de ${V.formatBRL(value)}` };
    });
  }

  function buildBoletoLine(amount) {
    const cents = String(Math.round(amount * 100)).padStart(10, '0');
    return `00190.00009 01234.567891 23456.789012 9 ${String(9000 + BOLETO_DUE_DAYS).padStart(4, '0')}${cents}`;
  }

  function boletoDueDate() {
    return V.addDays(V.today, BOLETO_DUE_DAYS);
  }

  function describePayment(methodId, installments) {
    if (methodId === 'card') return installments > 1 ? `Cartão · ${installments}x` : 'Cartão · à vista';
    return findPaymentMethod(methodId).label;
  }

  Object.assign(V, {
    PAYMENT_METHODS,
    ALL_PAYMENT_METHODS,
    PIX_TERMS,
    pendingBadgeHtml,
    BOOKING_CHANNELS,
    findChannel,
    findPaymentMethod,
    isPaymentMethodAvailable: isMethodAvailable,
    paymentUnavailableReason: unavailableReason,
    chargeFor,
    PAYMENT_PLANS,
    balanceDueDate,
    canPayDeposit,
    planLabel,
    describeBalance,
    buildInstallments,
    buildBoletoLine,
    boletoDueDate,
    describePayment
  });
}(window));
