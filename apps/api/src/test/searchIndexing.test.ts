// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildRobotsTxt, buildSitemapUrl, withNoindexHeader, withNoindexMeta } from '@/infra/http/searchIndexing';

describe('searchIndexing', () => {
  test('produção libera e lista o sitemap; fora dela bloqueia sem citar o sitemap', () => {
    expect(buildRobotsTxt({ isIndexable: true, sitemapUrl: 'https://exemplo.test/sitemap.xml' })).toBe('User-agent: *\nAllow: /\nSitemap: https://exemplo.test/sitemap.xml\n');
    expect(buildRobotsTxt({ isIndexable: false, sitemapUrl: 'https://exemplo.test/sitemap.xml' })).toBe('User-agent: *\nDisallow: /\n');
  });

  test('o sitemap usa o host público em https', () => {
    expect(buildSitemapUrl({ request: new Request('http://staging.exemplo.test/robots.txt'), sitemapPath: '/sitemap.xml' })).toBe('https://staging.exemplo.test/sitemap.xml');
  });

  test('o cabeçalho noindex entra também em respostas imutáveis (redirect) e mantém status e cabeçalhos', () => {
    const response = withNoindexHeader(Response.redirect('https://exemplo.test/', 302));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://exemplo.test/');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  test('a meta robots entra logo depois do <head>', () => {
    expect(withNoindexMeta('<html><head><title>x</title></head></html>')).toBe('<html><head><meta name="robots" content="noindex, nofollow" /><title>x</title></head></html>');
  });
});
