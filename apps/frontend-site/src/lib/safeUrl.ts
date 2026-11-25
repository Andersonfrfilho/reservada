// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export function isSafeUrl(url: string): boolean {
  return /^(https?:\/\/|\/)/i.test(url.trim());
}
