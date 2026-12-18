// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Mask while typing: CPF "000.000.000-00" up to 11 digits, CNPJ "00.000.000/0000-00" from the 12th. Letters of an alphanumeric CNPJ are kept.
export function maskTakerDocument(raw: string): string {
  const digits = raw.replace(/[^0-9A-Za-z]/gu, '').toUpperCase().slice(0, 14);
  if (digits.length <= 11) {
    return digits.replace(/^(.{3})(.)/u, '$1.$2').replace(/^(.{3}\..{3})(.)/u, '$1.$2').replace(/^(.{3}\..{3}\..{3})(.)/u, '$1-$2');
  }
  return digits.replace(/^(.{2})(.)/u, '$1.$2').replace(/^(.{2}\..{3})(.)/u, '$1.$2').replace(/^(.{2}\..{3}\..{3})(.)/u, '$1/$2').replace(/^(.{2}\..{3}\..{3}\/.{4})(.)/u, '$1-$2');
}
