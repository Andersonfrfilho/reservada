// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { ApiError } from '../api/ApiError';
import { buildWhatsappLink, maskEmail, toAccountError } from './accountSelfService';

describe('buildWhatsappLink', () => {
  test('keeps only the digits of the number and encodes the message', () => {
    expect(buildWhatsappLink({ number: '+55 (11) 4000-0000', message: 'Confirmar meu número: 482913' })).toBe('https://wa.me/551140000000?text=Confirmar%20meu%20n%C3%BAmero%3A%20482913');
  });
});

describe('toAccountError', () => {
  test('wrong current password goes to the password field', () => {
    expect(toAccountError(new ApiError({ status: 403, code: 'CURRENT_PASSWORD_INVALID', message: 'A senha atual não confere' }))).toEqual({ field: 'currentPassword', message: 'A senha atual não confere' });
  });
  test('409 goes to the field named in the details', () => {
    expect(toAccountError(new ApiError({ status: 409, code: 'GUEST_PHONE_ALREADY_USED', message: 'x', fieldErrors: { phone: 'Este telefone já está em outra conta.' } })).field).toBe('phone');
    expect(toAccountError(new ApiError({ status: 409, code: 'GUEST_EMAIL_ALREADY_USED', message: 'x', fieldErrors: { email: 'Este e-mail já tem cadastro.' } })).field).toBe('email');
  });
  test('429 asks to wait; anything else is general', () => {
    expect(toAccountError(new ApiError({ status: 429, code: 'RATE_LIMITED', message: 'x' })).message).toContain('Aguarde');
    expect(toAccountError(new Error('boom')).field).toBe('general');
  });
});

describe('maskEmail', () => {
  test('keeps the first letters and the domain ending only', () => {
    expect(maskEmail('maria@gmail.com')).toBe('m***@g***.com');
    expect(maskEmail('a@b.com.br')).toBe('a***@b***.com.br');
  });
});
