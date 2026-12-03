// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { createFrontendContextHandler, FRONTEND_CONTEXT_PATH } from '@/infra/http/frontendContext';

const handler = createFrontendContextHandler({
  loadSiteBootstrap: async (locale) => ({ locale } as never),
  loadThemeStyles: async () => undefined,
  loadLegalDocument: async (path, locale) => (path === 'termos' ? { title: `Termos ${locale}`, description: '', bodyHtml: '' } : undefined),
  loadTenantFavicon: async () => ({ mime: 'image/png', bytes: Buffer.from([1, 2, 3]) }),
  loadSitePost: async (reference) => (reference === 'abc123-do-mundo' ? ({ title: 'Do mundo' } as never) : undefined),
});
const get = (path: string): Promise<Response | undefined> => handler(new Request(`http://api.internal${path}`));

describe('frontend context (site and panel services ask the api for the first byte)', () => {
  it('answers the bootstrap in the requested language', async () => {
    const response = await get(`${FRONTEND_CONTEXT_PATH.BOOTSTRAP}?locale=en`);
    expect(await response?.json()).toEqual({ data: { locale: 'en' } });
  });

  it('answers 204 when there is nothing to inject', async () => {
    expect((await get(FRONTEND_CONTEXT_PATH.THEME))?.status).toBe(204);
    expect((await get(`${FRONTEND_CONTEXT_PATH.LEGAL}?path=produtos`))?.status).toBe(204);
  });

  it('serves the legal head and the favicon bytes', async () => {
    expect(await (await get(`${FRONTEND_CONTEXT_PATH.LEGAL}?path=termos&locale=es`))?.json()).toEqual({ data: { title: 'Termos es', description: '', bodyHtml: '' } });
    const favicon = await get(FRONTEND_CONTEXT_PATH.FAVICON);
    expect(favicon?.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await favicon!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('answers the published post of a news page, so a shared link previews the post', async () => {
    expect(await (await get(`${FRONTEND_CONTEXT_PATH.POST}?reference=abc123-do-mundo`))?.json()).toEqual({ data: { title: 'Do mundo' } });
    expect((await get(`${FRONTEND_CONTEXT_PATH.POST}?reference=rascunho`))?.status).toBe(204);
  });

  it('leaves every other path and method to the router', async () => {
    expect(await get('/v1/health')).toBeUndefined();
    expect(await handler(new Request(`http://api.internal${FRONTEND_CONTEXT_PATH.THEME}`, { method: 'POST' }))).toBeUndefined();
  });
});
