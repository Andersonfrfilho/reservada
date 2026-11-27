// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { BillingAddress } from '@/infra/database/schema';
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, formatBrazilianDocument, isValidBrazilianDocument, normalizeBrazilianDocument } from '@/shared/text/brazilianDocuments';

export const BILLING_KIND = { PERSON: 'person', COMPANY: 'company' } as const;
export type BillingKind = (typeof BILLING_KIND)[keyof typeof BILLING_KIND];
export const BILLING_KINDS = [BILLING_KIND.PERSON, BILLING_KIND.COMPANY] as const;

const LEGAL_NAME_MINIMUM_LENGTH = 2;
const LEGAL_NAME_MAXIMUM_LENGTH = 200;

function isCnpj(value: string): boolean {
  return detectBrazilianDocumentKind(value) === BRAZILIAN_DOCUMENT_KIND.CNPJ && isValidBrazilianDocument(value);
}

// What the booker sends to bill the reservation to a company; `legalName` is only read when the CNPJ lookup is down.
export const billingRequestSchema = z.object({
  kind: z.literal(BILLING_KIND.COMPANY),
  cnpj: z.string().trim().max(30).refine(isCnpj, 'Informe um CNPJ válido').transform(normalizeBrazilianDocument),
  legalName: z.string().trim().min(LEGAL_NAME_MINIMUM_LENGTH, 'Informe a razão social').max(LEGAL_NAME_MAXIMUM_LENGTH).optional(),
});

export type BillingRequest = z.output<typeof billingRequestSchema>;

// What is stored (a snapshot of the lookup, or of what was typed when the lookup was down).
export type ResolvedBilling = {
  readonly cnpj: string;
  readonly legalName: string;
  readonly tradeName: string;
  readonly cnpjStatus: string | null;
  readonly isCnpjVerified: boolean;
  readonly address: BillingAddress | null;
};

export type BillingCompanyView = {
  readonly cnpj: string;
  readonly cnpjFormatted: string;
  readonly legalName: string;
  readonly tradeName: string;
  readonly cnpjStatus: string | null;
  readonly isCnpjVerified: boolean;
  readonly address: BillingAddress | null;
};

type BillingColumns = {
  readonly billingKind: string;
  readonly billingCnpj: string | null;
  readonly billingLegalName: string | null;
  readonly billingTradeName: string | null;
  readonly billingCnpjStatus: string | null;
  readonly billingCnpjVerified: boolean;
  readonly billingAddress: BillingAddress | null;
};

export function toBillingCompanyView(row: BillingColumns): BillingCompanyView | null {
  if (row.billingKind !== BILLING_KIND.COMPANY || !row.billingCnpj || !row.billingLegalName) return null;
  return {
    cnpj: row.billingCnpj, cnpjFormatted: formatBrazilianDocument(row.billingCnpj), legalName: row.billingLegalName,
    tradeName: row.billingTradeName || row.billingLegalName, cnpjStatus: row.billingCnpjStatus, isCnpjVerified: row.billingCnpjVerified, address: row.billingAddress,
  };
}
