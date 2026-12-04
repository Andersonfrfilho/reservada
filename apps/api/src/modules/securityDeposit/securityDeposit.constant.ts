// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const SECURITY_DEPOSIT_CHANNEL = { SITE: 'site', WHATSAPP: 'whatsapp', GUEST_AREA: 'guest_area' } as const;
export type SecurityDepositChannel = (typeof SECURITY_DEPOSIT_CHANNEL)[keyof typeof SECURITY_DEPOSIT_CHANNEL];

export const SECURITY_DEPOSIT_TERM_PATH = '/v1/security-deposit-terms';

export const SECURITY_DEPOSIT_MESSAGE = {
  NOT_ACCEPTED: 'Esta reserva fica dentro do prazo de cancelamento: leia e aceite o termo de caução para continuar',
  TERM_CHANGED: 'O termo de caução mudou desde que você abriu a página: leia de novo e aceite',
  NOT_REQUIRED: 'Esta reserva não tem caução',
  RESERVATION_CLOSED: 'Esta reserva não está mais ativa',
} as const;
