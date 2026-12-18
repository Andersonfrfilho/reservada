// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { reservations } from '@/infra/database/schema';
import { isValidCnpj, normalizeCnpj } from '@/shared/text/cnpj';
import { isValidCpf, normalizeCpf } from '@/shared/text/cpf';

type ReservationRow = typeof reservations.$inferSelect;

export type InvoiceTaker = { readonly document: string; readonly name: string; readonly email?: string | undefined };

// A document the way the issuer wants it (digits only) when it is a valid CPF or CNPJ; undefined otherwise.
export function readTakerDocument(raw: string): { readonly kind: 'cpf' | 'cnpj'; readonly digits: string } | undefined {
  const cpf = normalizeCpf(raw);
  if (cpf.length === 11 && isValidCpf(cpf)) return { kind: 'cpf', digits: cpf };
  const cnpj = normalizeCnpj(raw);
  if (cnpj.length === 14 && isValidCnpj(cnpj)) return { kind: 'cnpj', digits: cnpj };
  return undefined;
}

// Who the note is for: the company the reservation is in the name of (its CNPJ), else the guest with the CPF kept in the billing profile (sealed, with the guest's consent).
// No document anywhere = undefined: the note waits for a person to type it, and the issuer is never called with a blank taker.
export async function resolveTaker(params: {
  readonly row: ReservationRow;
  readonly storedCpfOf: (scope: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<string | undefined>;
}): Promise<InvoiceTaker | undefined> {
  const { row } = params;
  const email = row.guestEmail ?? undefined;
  if (row.billingKind === 'company' && row.billingCnpj && row.billingLegalName) {
    const company = readTakerDocument(row.billingCnpj);
    return company?.kind === 'cnpj' ? { document: company.digits, name: row.billingLegalName, email } : undefined;
  }
  const typedOnOrder = row.fiscalCpf ? readTakerDocument(row.fiscalCpf) : undefined;
  if (typedOnOrder?.kind === 'cpf') return { document: typedOnOrder.digits, name: row.guestName, email };
  if (!row.guestAccountId) return undefined;
  const stored = await params.storedCpfOf({ tenantId: row.tenantId, guestAccountId: row.guestAccountId });
  const person = stored ? readTakerDocument(stored) : undefined;
  return person ? { document: person.digits, name: row.guestName, email } : undefined;
}
