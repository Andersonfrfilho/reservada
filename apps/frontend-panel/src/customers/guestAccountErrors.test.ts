// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { ApiError } from '@/api/http';

import { describeRecoveryError } from './guestAccountErrors';

describe('describeRecoveryError', () => {
  test('e-mail repetido vai para o campo', () => {
    expect(describeRecoveryError(new ApiError(409, { code: 'GUEST_EMAIL_ALREADY_USED', message: 'x' }))).toEqual({ field: 'email', message: 'Este e-mail já tem outra conta.' });
  });
  test('429 diz quanto esperar, com ou sem o tempo', () => {
    expect(describeRecoveryError(new ApiError(429, { code: 'RATE_LIMITED', message: 'x', details: { retryAfterSeconds: 120 } })).message).toContain('2 min');
    expect(describeRecoveryError(new ApiError(429, { code: 'RATE_LIMITED', message: 'x' })).message).toContain('Aguarde');
  });
  test('outro erro mostra a mensagem do servidor', () => {
    expect(describeRecoveryError(new ApiError(500, { code: 'UNKNOWN', message: 'Falhou' }))).toEqual({ field: undefined, message: 'Falhou' });
  });
});
