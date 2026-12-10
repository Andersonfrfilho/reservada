// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

const VIACEP_URL = 'https://viacep.com.br/ws';
const LOOKUP_TIMEOUT_MILLISECONDS = 4_000;
const CACHE_TTL_MILLISECONDS = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 2_000;

// The third party's answer is untrusted input: only the address lines, every one optional. An unknown CEP comes back as `{ "erro": true }`.
const viaCepSchema = z.object({
  erro: z.union([z.boolean(), z.string()]).optional(),
  logradouro: z.string().trim().max(160).nullish(),
  bairro: z.string().trim().max(80).nullish(),
  localidade: z.string().trim().max(80).nullish(),
  uf: z.string().trim().max(2).nullish(),
});

export type PostalCodeAddress = { readonly street: string; readonly district: string; readonly city: string; readonly state: string };
// `not-found`: the CEP does not exist. `unavailable`: timeout, network failure or an answer out of the schema (the guest types the address).
export type PostalCodeLookupResult = { readonly status: 'found'; readonly address: PostalCodeAddress } | { readonly status: 'not-found' } | { readonly status: 'unavailable' };

export type PostalCodeFetch = (url: string, init?: RequestInit) => Promise<Response>;

// Only the CEP (a public code, no personal data) leaves the server; nothing of the guest is stored, only the public street data in memory for a day.
export class PostalCodeLookupService {
  private readonly cache = new Map<string, { readonly expiresAt: number; readonly address: PostalCodeAddress }>();
  private readonly fetchFunction: PostalCodeFetch;
  private readonly now: () => number;

  constructor(options: { readonly fetchFunction?: PostalCodeFetch; readonly now?: () => number } = {}) {
    this.fetchFunction = options.fetchFunction ?? ((url, init) => fetch(url, init));
    this.now = options.now ?? Date.now;
  }

  // `postalCode` must already be 8 digits (checked by the caller): it is what goes into the URL.
  async lookup(postalCode: string): Promise<PostalCodeLookupResult> {
    const cached = this.cache.get(postalCode);
    if (cached && cached.expiresAt > this.now()) return { status: 'found', address: cached.address };
    try {
      const response = await this.fetchFunction(`${VIACEP_URL}/${postalCode}/json/`, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MILLISECONDS), headers: { accept: 'application/json' } });
      if (response.status === 400 || response.status === 404) return { status: 'not-found' };
      if (!response.ok) return { status: 'unavailable' };
      const parsed = viaCepSchema.safeParse(await response.json());
      if (!parsed.success) return { status: 'unavailable' };
      const { data } = parsed;
      if (data.erro === true || data.erro === 'true') return { status: 'not-found' };
      const address: PostalCodeAddress = { street: data.logradouro ?? '', district: data.bairro ?? '', city: data.localidade ?? '', state: (data.uf ?? '').toUpperCase() };
      if (address.city === '' || address.state.length !== 2) return { status: 'unavailable' };
      if (this.cache.size >= CACHE_LIMIT) this.cache.clear();
      this.cache.set(postalCode, { expiresAt: this.now() + CACHE_TTL_MILLISECONDS, address });
      return { status: 'found', address };
    } catch {
      return { status: 'unavailable' };
    }
  }
}
