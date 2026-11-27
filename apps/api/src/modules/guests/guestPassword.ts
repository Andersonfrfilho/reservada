// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Most reused passwords in Portuguese-speaking countries; the SDK has no breached-password list, so this stays in the app.
const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', 'password', 'password1', 'senha123', 'senha1234', 'senha@123', 'mudar123',
  'qwertyui', 'qwerty123', 'abcd1234', 'abc12345', 'abcdefgh', '12341234', '123123123', 'iloveyou', 'admin123', 'brasil123', 'brasil2020', 'brasil2024',
  'flamengo', 'corinthians', 'palmeiras', 'gabriel123', 'minhasenha', 'senhasenha', 'q1w2e3r4', '1q2w3e4r', 'passw0rd', 'welcome1', 'letmein1',
]);

export type PasswordProblem = 'too_short' | 'too_long' | 'too_common' | 'matches_identity';

export const PASSWORD_PROBLEM_MESSAGE: Readonly<Record<PasswordProblem, string>> = {
  too_short: `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
  too_long: `Use no máximo ${PASSWORD_MAX_LENGTH} caracteres`,
  too_common: 'Essa senha é muito comum. Escolha outra',
  matches_identity: 'A senha não pode ser seu telefone ou e-mail',
};

export function findPasswordProblem(params: { readonly password: string; readonly phone?: string | undefined; readonly email?: string | undefined }): PasswordProblem | undefined {
  const { password } = params;
  if (password.length < PASSWORD_MIN_LENGTH) return 'too_short';
  if (password.length > PASSWORD_MAX_LENGTH) return 'too_long';
  if (COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/.test(password)) return 'too_common';
  const digits = password.replace(/\D/g, '');
  const phoneDigits = params.phone?.replace(/\D/g, '') ?? '';
  if (digits.length >= 8 && phoneDigits.includes(digits)) return 'matches_identity';
  if (params.email && password.toLowerCase() === params.email.toLowerCase()) return 'matches_identity';
  return undefined;
}

// Same algorithm as the user module (Bun's argon2id default).
export function hashGuestPassword(password: string): Promise<string> {
  return Bun.password.hash(password);
}

export function verifyGuestPassword(params: { readonly password: string; readonly hash: string }): Promise<boolean> {
  return Bun.password.verify(params.password, params.hash);
}
