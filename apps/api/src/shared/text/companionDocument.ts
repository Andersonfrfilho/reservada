// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure module: panel and site import it too, so the companion document rule has one source for client and server.
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, formatBrazilianDocument, isValidBrazilianDocument, normalizeBrazilianDocument } from '@adatechnology/document-intake';

import { translateBookingPortuguese, type BookingTranslate } from '../booking/bookingText';

export const COMPANION_DOCUMENT_KIND = { ...BRAZILIAN_DOCUMENT_KIND, RG: 'rg' } as const;
export type CompanionDocumentKind = (typeof COMPANION_DOCUMENT_KIND)[keyof typeof COMPANION_DOCUMENT_KIND];

export type ParsedCompanionDocument = { readonly kind: CompanionDocumentKind; readonly value: string };

export const RG_MINIMUM_LENGTH = 4;
export const RG_MAXIMUM_LENGTH = 20;
const RG_PATTERN = /^[0-9A-Z][0-9A-Z.\-/ ]*$/u;
const KIND_LABEL = { [COMPANION_DOCUMENT_KIND.CPF]: 'CPF', [COMPANION_DOCUMENT_KIND.CNPJ]: 'CNPJ' } as const;
// DDD + 9 + 8 digits, with or without the country code.
const MOBILE_PATTERN = /^(?:55)?\d{2}9\d{8}$/;

// 11 digits are a CPF and 14 characters a CNPJ (never an RG), so a wrong check digit is a problem, not a free-text RG.
// Returns the problem as text when the value cannot be stored.
export function parseCompanionDocument(raw: string, translate: BookingTranslate = translateBookingPortuguese): ParsedCompanionDocument | string {
  const typed = raw.trim();
  const kind = detectBrazilianDocumentKind(typed);
  if (kind) return isValidBrazilianDocument(typed) ? { kind, value: normalizeBrazilianDocument(typed) } : translate('stay.form.documentInvalid', { kind: KIND_LABEL[kind] });
  const value = typed.replace(/\s+/g, ' ').toUpperCase();
  if (value.length < RG_MINIMUM_LENGTH || value.length > RG_MAXIMUM_LENGTH || !RG_PATTERN.test(value)) {
    return translate('stay.form.documentRgOrCpf', { minimum: RG_MINIMUM_LENGTH, maximum: RG_MAXIMUM_LENGTH });
  }
  return { kind: COMPANION_DOCUMENT_KIND.RG, value };
}

// A complete CPF/CNPJ gets its mask as soon as it is typed; anything else (an RG) stays as typed.
export function formatCompanionDocumentInput(typed: string): string {
  return detectBrazilianDocumentKind(typed) ? formatBrazilianDocument(typed) : typed;
}

export function isBrazilianMobilePhone(raw: string): boolean {
  return MOBILE_PATTERN.test(raw.replace(/\D/g, ''));
}
