// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const REFUND_POLICY = [
    { minDays: 7, percent: 100, label: '7 dias ou mais antes' },
    { minDays: 3, percent: 50, label: 'De 3 a 6 dias antes' },
    { minDays: 0, percent: 0, label: 'Menos de 3 dias antes' }
  ];
  const STATUS_META = {
    confirmed: { label: 'Confirmada', icon: 'check-circle', className: 'is-confirmed' },
    pending: { label: 'Aguardando Pix', icon: 'clock', className: 'is-pending' },
    completed: { label: 'Concluída', icon: 'history', className: 'is-completed' },
    cancelled: { label: 'Cancelada', icon: 'x-circle', className: 'is-cancelled' }
  };

  function stayBooking(params) {
    const { code, unitId, startOffset, nights, adults, children, status } = params;
    const checkIn = V.addDays(V.today, startOffset);
    return { code, unitId, status, adults, children, checkInISO: V.toISO(checkIn), checkOutISO: V.toISO(V.addDays(checkIn, nights)), remainingSeconds: params.remainingSeconds };
  }

  function createGuestAccount() {
    return {
      name: 'Marina Souza',
      phone: '(35) 9 9812-3456',
      email: 'marina.souza@exemplo.com',
      preferences: ['crib'],
      bookings: [
        stayBooking({ code: 'R-1081', unitId: 'chale3', startOffset: 12, nights: 2, adults: 2, children: 1, status: 'confirmed' }),
        stayBooking({ code: 'R-1086', unitId: 'chale4', startOffset: 31, nights: 3, adults: 4, children: 0, status: 'pending', remainingSeconds: 5040 }),
        stayBooking({ code: 'R-0977', unitId: 'casa', startOffset: -62, nights: 3, adults: 6, children: 2, status: 'completed' }),
        stayBooking({ code: 'R-0904', unitId: 'chale2', startOffset: -151, nights: 2, adults: 2, children: 0, status: 'completed' })
      ]
    };
  }

  function daysUntil(booking) {
    return V.diffInDays(V.today, V.parseISO(booking.checkInISO));
  }

  function describeCountdown(booking) {
    const days = daysUntil(booking);
    if (days <= 0) return 'é hoje';
    if (days === 1) return 'falta 1 dia';
    return `faltam ${days} dias`;
  }

  function cancellationQuote(booking) {
    const days = daysUntil(booking);
    const rule = REFUND_POLICY.find((entry) => days >= entry.minDays);
    const stay = V.calculateStay(booking.unitId, booking.checkInISO, booking.checkOutISO);
    const paidDeposit = booking.status === 'confirmed' ? stay.deposit : 0;
    return { days, rule, paidDeposit, refund: Math.round(paidDeposit * rule.percent) / 100 };
  }

  V.REFUND_POLICY = REFUND_POLICY;
  V.STATUS_META = STATUS_META;
  V.createGuestAccount = createGuestAccount;
  V.describeCountdown = describeCountdown;
  V.daysUntil = daysUntil;
  V.cancellationQuote = cancellationQuote;
}(window));
