// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Informative copy of docs/preview/assets/payment-methods.js; nothing is paid on the site in Pacote A.
export const PIX_TERMS = [
  { icon: 'shield', label: 'Sinal de 30% a 50% garante a data' },
  { icon: 'calendar', label: 'Saldo até 7 dias úteis antes da chegada' },
  { icon: 'check-circle', label: 'Nada a pagar na entrada' },
  { icon: 'refresh', label: 'Caução devolvida por Pix' },
] as const;

export const PAYMENT_METHODS = [
  { id: 'pix', icon: 'qr', label: 'Pix', hint: 'Sinal para garantir a data', isConfirmed: true },
  { id: 'card', icon: 'credit-card', label: 'Cartão de crédito', hint: 'À vista ou parcelado, condições a confirmar', isConfirmed: false },
  { id: 'debit', icon: 'credit-card', label: 'Cartão de débito', hint: 'À vista, no cartão de débito', isConfirmed: false },
  { id: 'boleto', icon: 'barcode', label: 'Boleto', hint: 'Valor total, vence em 2 dias', isConfirmed: false },
  { id: 'transfer', icon: 'refresh', label: 'Transferência', hint: 'Sinal por TED, conferido pela equipe em até 24 h', isConfirmed: false },
] as const;
