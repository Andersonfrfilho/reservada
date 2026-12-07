// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { statusWord } from '@/modules/whatsapp/flows/myReservationData';

describe('"Minha reserva" status wording', () => {
  test('a reservation waiting for payment is not described as waiting for the team', () => {
    expect(statusWord('awaiting_payment')).toBe('reserva aguardando pagamento');
    expect(statusWord('pending')).toBe('aguardando a confirmação da equipe');
    expect(statusWord('confirmed')).toBe('confirmada');
  });
});
