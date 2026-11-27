// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { CompanyAddress } from '@/modules/company/company.types';
import { normalizeBrazilianDocument } from '@/shared/text/brazilianDocuments';

const BRASIL_API_CNPJ_URL = 'https://brasilapi.com.br/api/cnpj/v1';
const LOOKUP_TIMEOUT_MILLISECONDS = 4_000;
const CACHE_TTL_MILLISECONDS = 24 * 60 * 60 * 1000;
const ACTIVE_REGISTRATION_STATUS = 'ATIVA';

// Third-party response is untrusted input: only what the booking uses, all optional but the names.
const brasilApiCnpjSchema = z.object({
  razao_social: z.string().trim().min(1).max(200),
  nome_fantasia: z.string().trim().max(200).nullish(),
  descricao_situacao_cadastral: z.string().trim().min(1).max(40),
  cep: z.union([z.string(), z.number()]).nullish(),
  logradouro: z.string().trim().max(160).nullish(),
  numero: z.string().trim().max(20).nullish(),
  complemento: z.string().trim().max(80).nullish(),
  bairro: z.string().trim().max(80).nullish(),
  municipio: z.string().trim().max(80).nullish(),
  uf: z.string().trim().max(2).nullish(),
});

export type CnpjCompany = {
  readonly cnpj: string;
  readonly legalName: string;
  readonly tradeName: string;
  readonly registrationStatus: string;
  readonly isActive: boolean;
  readonly address: CompanyAddress;
};

// `unavailable`: timeout, network failure, unknown CNPJ or an answer that does not match the schema; the booking goes on unverified.
export type CnpjLookupResult = { readonly status: 'found'; readonly company: CnpjCompany } | { readonly status: 'unavailable' };

type CacheEntry = { readonly expiresAt: number; readonly company: CnpjCompany };

export type CnpjFetch = (url: string, init?: RequestInit) => Promise<Response>;
export type CnpjLookupOptions = { readonly fetchFunction?: CnpjFetch; readonly now?: () => number };

export class CnpjLookupService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly fetchFunction: CnpjFetch;
  private readonly now: () => number;

  constructor(options: CnpjLookupOptions = {}) {
    this.fetchFunction = options.fetchFunction ?? ((url, init) => fetch(url, init));
    this.now = options.now ?? Date.now;
  }

  // `cnpj` must already be a valid CNPJ (checked by the caller): it is what goes into the URL.
  async lookup(cnpj: string): Promise<CnpjLookupResult> {
    const normalized = normalizeBrazilianDocument(cnpj);
    const cached = this.cache.get(normalized);
    if (cached && cached.expiresAt > this.now()) return { status: 'found', company: cached.company };
    const company = await this.fetchCompany(normalized);
    if (!company) return { status: 'unavailable' };
    this.cache.set(normalized, { expiresAt: this.now() + CACHE_TTL_MILLISECONDS, company });
    return { status: 'found', company };
  }

  private async fetchCompany(cnpj: string): Promise<CnpjCompany | undefined> {
    try {
      const response = await this.fetchFunction(`${BRASIL_API_CNPJ_URL}/${cnpj}`, {
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MILLISECONDS), headers: { accept: 'application/json' },
      });
      if (!response.ok) return undefined;
      const parsed = brasilApiCnpjSchema.safeParse(await response.json());
      return parsed.success ? toCompany({ cnpj, data: parsed.data }) : undefined;
    } catch {
      return undefined;
    }
  }
}

function toCompany(params: { readonly cnpj: string; readonly data: z.output<typeof brasilApiCnpjSchema> }): CnpjCompany {
  const { data } = params;
  const status = data.descricao_situacao_cadastral.toUpperCase();
  return {
    cnpj: params.cnpj, legalName: data.razao_social, tradeName: data.nome_fantasia || data.razao_social, registrationStatus: status,
    isActive: status === ACTIVE_REGISTRATION_STATUS,
    address: {
      postalCode: String(data.cep ?? '').replace(/\D/g, ''), street: data.logradouro ?? '', streetNumber: data.numero ?? '', complement: data.complemento ?? '',
      district: data.bairro ?? '', city: data.municipio ?? '', state: (data.uf ?? '').toUpperCase(),
    },
  };
}
