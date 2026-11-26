// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const TRUSTED_PROXY_HEADER = { NONE: 'none', X_REAL_IP: 'x-real-ip', X_FORWARDED_FOR: 'x-forwarded-for' } as const;
export type TrustedProxyHeader = (typeof TRUSTED_PROXY_HEADER)[keyof typeof TRUSTED_PROXY_HEADER];

const UNKNOWN_CLIENT = 'unknown';

// Only the header the edge sets itself is believed; a copy sent by the client in any other header is ignored.
// x-forwarded-for takes the last hop (the one the edge appended), never the first (client-controlled).
export function resolveClientIp(params: {
  readonly request: Request;
  readonly socketAddress: string | undefined;
  readonly trustedHeader: TrustedProxyHeader;
}): string {
  const { request, socketAddress, trustedHeader } = params;
  if (trustedHeader === TRUSTED_PROXY_HEADER.X_REAL_IP) {
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }
  if (trustedHeader === TRUSTED_PROXY_HEADER.X_FORWARDED_FOR) {
    const lastHop = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
    if (lastHop) return lastHop;
  }
  return socketAddress || UNKNOWN_CLIENT;
}
