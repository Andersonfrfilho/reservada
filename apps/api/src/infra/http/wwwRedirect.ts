// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The site lives on the bare domain: www.<domain> answers 301 to it, keeping path and query, so search engines see one address.

const WWW_PREFIX = 'www.';

export function redirectWwwHost(request: Request): Response | undefined {
  const url = new URL(request.url);
  if (!url.hostname.startsWith(WWW_PREFIX)) return undefined;
  const bareHost = url.host.slice(WWW_PREFIX.length);
  return new Response(null, { status: 301, headers: { location: `https://${bareHost}${url.pathname}${url.search}` } });
}
