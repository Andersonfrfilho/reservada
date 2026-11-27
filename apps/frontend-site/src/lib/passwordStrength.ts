// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type PasswordStrength = { readonly level: 'empty' | 'weak' | 'medium' | 'strong'; readonly label: string; readonly score: number };

const MINIMUM_LENGTH = 8;
const STRONG_LENGTH = 12;

// A hint, not a gate: the server refuses weak and common passwords; this only tells the person how far they are.
export function measurePassword(password: string): PasswordStrength {
  if (password.length === 0) return { level: 'empty', label: `Use pelo menos ${MINIMUM_LENGTH} caracteres`, score: 0 };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (password.length < MINIMUM_LENGTH) return { level: 'weak', label: `Faltam ${MINIMUM_LENGTH - password.length} caracteres`, score: 1 };
  if (password.length >= STRONG_LENGTH && kinds >= 3) return { level: 'strong', label: 'Senha forte', score: 3 };
  if (kinds >= 2) return { level: 'medium', label: 'Boa. Misturar letras, números e símbolos deixa mais forte', score: 2 };
  return { level: 'weak', label: 'Fraca. Misture letras e números', score: 1 };
}

export const PASSWORD_MINIMUM_LENGTH = MINIMUM_LENGTH;
