// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const UNIQUE_VIOLATION = '23505';

export function generatePublicCode(prefix: string): string {
  let suffix = '';
  for (let index = 0; index < CODE_LENGTH; index += 1) suffix += ALPHABET[randomInt(ALPHABET.length)];
  return `${prefix}-${suffix}`;
}

export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code;
  return code === UNIQUE_VIOLATION;
}

// Drizzle wraps the driver error: the Postgres fields live on the error or on its cause.
export function isUniqueViolationOf(error: unknown, constraintName: string): boolean {
  if (!isUniqueViolation(error)) return false;
  const constraint = (error as { constraint_name?: unknown }).constraint_name ?? (error as { cause?: { constraint_name?: unknown } }).cause?.constraint_name;
  return constraint === constraintName;
}

export async function insertWithUniqueCode<TResult>(params: {
  readonly prefix: string;
  readonly insert: (code: string) => Promise<TResult>;
}): Promise<TResult> {
  // Each attempt is expected to run inside its own savepoint (see callers) so a collision does not abort the outer transaction.
  const maximumAttempts = 5;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await params.insert(generatePublicCode(params.prefix));
    } catch (error) {
      if (!isUniqueViolation(error) || attempt >= maximumAttempts) throw error;
    }
  }
}
