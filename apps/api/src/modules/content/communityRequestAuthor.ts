// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorIdentity, CommunityAuthorPort } from '@adatechnology/content-contracts';

// The headers object lives as long as one request, so the session lookup runs once for limiter, audit and module handler.
export function memoizeAuthorPerRequest(port: CommunityAuthorPort): CommunityAuthorPort {
  const resolved = new WeakMap<object, Promise<CommunityAuthorIdentity | undefined>>();
  return {
    resolveAuthor: (params) => {
      const cached = resolved.get(params.headers);
      if (cached) return cached;
      const pending = port.resolveAuthor(params);
      resolved.set(params.headers, pending);
      return pending;
    },
    checkEligibility: (params) => port.checkEligibility(params),
  };
}
