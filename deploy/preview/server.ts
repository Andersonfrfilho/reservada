// Copyright (c) 2026 Anderson Fernandes — Ada Technology. All rights reserved. Proprietary.
// Serves the clickable prototype marked as a demo and kept out of search engines.
import { join, normalize } from 'node:path';

const SITE_ROOT = join(import.meta.dir, 'site');
const BANNER_PATH = '/__preview/banner.css';
const BANNER_HTML =
  '<div class="ada-preview-banner" role="note">Protótipo de demonstração da Ada Technology. ' +
  'Não é o site oficial do Sítio da Véinha: nomes, preços e Pix são fictícios e nenhum pagamento é real.</div>';
const BANNER_CSS =
  '.ada-preview-banner{position:sticky;top:0;z-index:9999;background:#141821;color:#fff;' +
  'font:600 13px/1.4 system-ui,sans-serif;text-align:center;padding:8px 16px}';

const SECURITY_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=()',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'",
} as const;

function respond(body: BodyInit | null, init: ResponseInit = {}): Response {
  return new Response(body, { ...init, headers: { ...SECURITY_HEADERS, ...init.headers } });
}

function resolveFilePath(pathname: string): string | undefined {
  const relative = normalize(decodeURIComponent(pathname));
  const filePath = join(SITE_ROOT, relative.endsWith('/') ? `${relative}index.html` : relative);
  return filePath.startsWith(`${SITE_ROOT}/`) ? filePath : undefined;
}

async function serveFile(pathname: string): Promise<Response> {
  if (pathname === BANNER_PATH) return respond(BANNER_CSS, { headers: { 'Content-Type': 'text/css' } });
  const filePath = resolveFilePath(pathname);
  const file = filePath ? Bun.file(filePath) : undefined;
  if (!file || !(await file.exists())) return respond('Not found', { status: 404 });
  if (!filePath?.endsWith('.html')) return respond(file);
  const html = (await file.text())
    .replace('</head>', `<link rel="stylesheet" href="${BANNER_PATH}"><meta name="robots" content="noindex"></head>`)
    .replace(/<body([^>]*)>/, `<body$1>${BANNER_HTML}`);
  return respond(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/robots.txt') return respond('User-agent: *\nDisallow: /\n');
    return serveFile(pathname);
  },
});
