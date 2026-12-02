// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { createSitemapHandler } from '@/modules/content/sitemap';
import { buildSiteJsonLd, priceRangeOf } from '@/infra/http/siteJsonLd';
import { renderSiteBody } from '@/infra/http/sitePrerender';
import { readSitePageQuery, resolveSitePage, truncateDescription } from '@/infra/http/siteSeo';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { toPublicCompanyContact } from '@/modules/company/publicCompanyContact';

const INDEX = '<!doctype html><html lang="pt-BR"><head><meta name="description" content="Produto" /><title>Reservada</title><link rel="icon" href="/favicon.svg" /></head><body><div id="root"></div></body></html>';
const HERO = '/v1/public/pousada-exemplo/media/hero-1';

type BootstrapOptions = { readonly withCompany?: boolean; readonly withLodging?: boolean; readonly withMenu?: boolean; readonly name?: string };

function bootstrapOf(options: BootstrapOptions = {}): SiteBootstrap {
  const { withCompany = true, withLodging = true, withMenu = true, name = 'Pousada Exemplo' } = options;
  return {
    config: { tenantSlug: 'pousada-exemplo', environment: 'production', basePath: '/', publicBaseUrl: 'https://pousada.example' },
    site: {
      name, tagline: 'Descanso na praia', cityLabel: 'Cidade Exemplo', regionLabel: 'EX', brand: { faviconUrl: null, logoUrl: '/v1/public/pousada-exemplo/media/logo' },
      photos: { hero: [HERO], gallery: ['/v1/public/pousada-exemplo/media/g1'] }, about: { isEnabled: true, title: 'Nossa casa', summary: 'Uma casa de campo.', body: 'Primeiro parágrafo.\n\nSegundo <b>parágrafo</b>.' },
      restaurant: { title: withMenu ? 'Café da Casa' : '', summary: withMenu ? 'Cozinha caseira.' : '' }, news: { hasPosts: true },
      socialLinks: { instagram: 'https://instagram.com/exemplo', whatsapp: '5500900000001' }, location: { latitude: -1.5, longitude: -2.5, routeUrl: null },
      businessHours: [{ weekday: 1, opensAt: '08:00', closesAt: '18:00' }], packages: { lodging: [], event: [] },
    },
    showcase: {
      packages: withLodging ? [
        { id: 'pkg-1', category: 'lodging', name: 'Suíte 101', description: 'Suíte com varanda e vista para o jardim.', priceCents: 30000, includes: 'Café', capacity: '2 pessoas', photoUrl: '/v1/public/pousada-exemplo/media/p1', details: undefined },
        { id: 'pkg-2', category: 'event', name: 'Festa <Grande>', description: '', priceCents: 90000, includes: '', capacity: '50 pessoas', photoUrl: null, details: undefined },
      ] : [],
      addons: [], menu: { sections: withMenu ? [{ name: 'Pratos', items: [{ id: 'm1', name: 'Café', priceCents: 1500 }] }] : [] },
    },
    ...(withCompany ? { company: { phone: '11900000000', address: { street: 'Rua Exemplo', streetNumber: '10', district: 'Centro', city: 'Cidade Exemplo', state: 'EX', postalCode: '12345678' } } } : {}),
  } as unknown as SiteBootstrap;
}

describe('page head resolver', () => {
  test('home and products use real data, not only the tagline', () => {
    const home = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'pt-BR', pagePath: '/', query: {} });
    expect(home.title).toBe('Pousada Exemplo — hospedagem, eventos e restaurante em Cidade Exemplo, EX');
    expect(home.description).toContain('Faça seu pedido de reserva');
    expect(home.imageUrl).toBe(`https://pousada.example${HERO}`);
    const products = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'en', pagePath: '/produtos', query: { tipo: 'hospedagem' } });
    expect(products.title).toBe('Lodging — Pousada Exemplo');
    expect(products.description).toBe('Lodging at Pousada Exemplo in Cidade Exemplo, EX: Suíte 101.');
    expect(products.offers.map((offer) => offer.id)).toEqual(['pkg-1']);
  });

  test('missing data is omitted, never invented', () => {
    const bare = bootstrapOf({ withLodging: false, withMenu: false });
    const home = resolveSitePage({ bootstrap: { ...bare, site: { ...bare.site, cityLabel: '', regionLabel: '' } }, locale: 'es', pagePath: '/', query: {} });
    expect(home.title).toBe('Pousada Exemplo — Descanso na praia');
  });

  test('detail uses the offer name, description excerpt, photo and keeps ?id= in the canonical path', () => {
    const detail = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'zh-CN', pagePath: '/detalhe', query: { id: 'pkg-1' } });
    expect(detail.title).toBe('Suíte 101 — Pousada Exemplo');
    expect(detail.description).toBe('Suíte com varanda e vista para o jardim.');
    expect(detail.imageUrl).toBe('https://pousada.example/v1/public/pousada-exemplo/media/p1');
    expect(detail.canonicalPath).toBe('/detalhe?id=pkg-1');
    const unknown = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'pt-BR', pagePath: '/detalhe', query: { id: 'nope' } });
    expect(unknown.canonicalPath).toBe('/detalhe');
  });

  test('about page and query reading', () => {
    expect(resolveSitePage({ bootstrap: bootstrapOf(), locale: 'pt-BR', pagePath: '/nossa-historia', query: {} }).title).toBe('Nossa casa — Pousada Exemplo');
    expect(readSitePageQuery(new URLSearchParams('id=a"b&tipo=eventos')).id).toBeUndefined();
    expect(readSitePageQuery(new URLSearchParams('id=abc-1')).id).toBe('abc-1');
    expect(truncateDescription('palavra '.repeat(40)).length).toBeLessThanOrEqual(160);
  });
});

describe('prerendered body', () => {
  test('lists offers with escaped text, prices and links', () => {
    const bootstrap = bootstrapOf();
    const page = resolveSitePage({ bootstrap, locale: 'pt-BR', pagePath: '/', query: {} });
    const body = renderSiteBody({ page, bootstrap, locale: 'pt-BR' });
    expect(body).toContain('<h1>Pousada Exemplo</h1>');
    expect(body).toContain('Festa &lt;Grande&gt;');
    expect(body).not.toContain('<Grande>');
    expect(body).toContain('a partir de');
    expect(body).toContain('href="/detalhe?id=pkg-1"');
    expect(body).toContain('<address>Rua Exemplo, 10 - Centro, Cidade Exemplo - EX, 12345678</address>');
  });

  test('about body paragraphs are escaped', () => {
    const bootstrap = bootstrapOf();
    const page = resolveSitePage({ bootstrap, locale: 'pt-BR', pagePath: '/nossa-historia', query: {} });
    expect(renderSiteBody({ page, bootstrap, locale: 'pt-BR' })).toContain('Segundo &lt;b&gt;parágrafo&lt;/b&gt;.');
  });
});

describe('JSON-LD', () => {
  test('builds both nodes from tenant data and omits what is missing', () => {
    const script = buildSiteJsonLd({ bootstrap: bootstrapOf(), locale: 'pt-BR' });
    const data = JSON.parse(/>(.*)<\/script>/s.exec(script)?.[1] ?? 'null');
    expect(data['@graph'].map((node: { '@type': string }) => node['@type'])).toEqual(['LodgingBusiness', 'Restaurant']);
    const lodging = data['@graph'][0];
    expect(lodging.telephone).toBe('+5511900000000');
    expect(lodging.address).toEqual({ '@type': 'PostalAddress', streetAddress: 'Rua Exemplo, 10 - Centro', addressLocality: 'Cidade Exemplo', addressRegion: 'EX', postalCode: '12345-678', addressCountry: 'BR' });
    expect(lodging.geo.latitude).toBe(-1.5);
    expect(lodging.priceRange).toBe('R$ 300–900');
    expect(lodging.sameAs).toEqual(['https://instagram.com/exemplo']);
    expect(lodging.openingHoursSpecification[0]).toEqual({ '@type': 'OpeningHoursSpecification', dayOfWeek: 'Monday', opens: '08:00', closes: '18:00' });
    const withoutCompany = JSON.parse(/>(.*)<\/script>/s.exec(buildSiteJsonLd({ bootstrap: bootstrapOf({ withCompany: false }), locale: 'pt-BR' }))?.[1] ?? 'null');
    expect(withoutCompany['@graph'][0].address).toBeUndefined();
    expect(withoutCompany['@graph'][0].telephone).toBe('+5500900000001');
  });

  test('no lodging and no restaurant means no markup; `<` is escaped', () => {
    expect(buildSiteJsonLd({ bootstrap: bootstrapOf({ withLodging: false, withMenu: false }), locale: 'pt-BR' })).toBe('');
    expect(buildSiteJsonLd({ bootstrap: bootstrapOf({ name: '</script>x' }), locale: 'pt-BR' })).not.toContain('</script>x');
    expect(priceRangeOf([null, 0])).toBeUndefined();
  });

  test('company contact keeps only public fields', () => {
    const contact = toPublicCompanyContact({ tradeName: 'x', legalName: 'Razão', taxId: '1', municipalRegistration: '', stateRegistration: '', email: 'a@b.c', phone: '1', address: { postalCode: '1', street: 's', streetNumber: '2', complement: 'c', district: 'd', city: 'e', state: 'f' } });
    expect(JSON.stringify(contact)).not.toContain('Razão');
    expect(JSON.stringify(contact)).not.toContain('a@b.c');
    expect(contact.address).not.toHaveProperty('complement');
  });
});

let repositoryRoot: string;
beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-seo-'));
  for (const app of ['frontend-site', 'frontend-panel']) {
    await mkdir(join(repositoryRoot, `apps/${app}/dist`), { recursive: true });
    await writeFile(join(repositoryRoot, `apps/${app}/dist/index.html`), INDEX);
  }
});
afterAll(() => rm(repositoryRoot, { recursive: true, force: true }));

async function serve(path: string, bootstrap: SiteBootstrap = bootstrapOf()): Promise<string> {
  const handler = createStaticHandler({ repositoryRoot, loadSiteBootstrap: async () => bootstrap });
  return (await (await handler(new Request(`http://localhost${path}`)))?.text()) ?? '';
}

describe('served page', () => {
  test('detail page carries its own head, canonical with ?id=, body, and no executable inline script', async () => {
    const html = await serve('/en/detalhe?id=pkg-1&utm=x');
    expect(html).toContain('<title>Suíte 101 — Pousada Exemplo</title>');
    expect(html).toContain('<meta property="og:url" content="https://pousada.example/en/detalhe?id=pkg-1" />');
    expect(html).toContain('<link rel="canonical" href="https://pousada.example/en/detalhe?id=pkg-1" data-locale-head="canonical" />');
    expect(html).toContain('hreflang="zh-Hans" href="https://pousada.example/zh/detalhe?id=pkg-1"');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<div id="root"><main class="site-prerender"><h1>Suíte 101</h1>');
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((match) => match[1] ?? '');
    expect(scripts.length).toBeGreaterThan(0);
    for (const attributes of scripts) expect(attributes).toMatch(/type="application\/(ld\+)?json"|src=/);
  });

  test('landing has JSON-LD; legal-style paths keep the generic head with og:url', async () => {
    expect(await serve('/')).toContain('<script type="application/ld+json">');
    const other = await serve('/cardapio');
    expect(other).not.toContain('ld+json');
    expect(other).toContain('<meta property="og:url" content="https://pousada.example/cardapio" />');
  });
});

describe('sitemap', () => {
  test('lists every offer detail page in each language', async () => {
    const handler = createSitemapHandler({
      content: { useCases: {} } as never, tenantsService: { findBySlugOrUndefined: async () => ({ id: 'tenant-1' }) } as never, defaultTenantSlug: 'pousada-exemplo',
      publicBaseUrl: 'https://pousada.example', siteBasePath: '/', isIndexable: true, listOfferIds: async () => ['pkg-1'],
    });
    const xml = (await (await handler(new Request('http://localhost/sitemap.xml')))?.text()) ?? '';
    expect(xml).toContain('https://pousada.example/detalhe?id=pkg-1</loc>');
    expect(xml).toContain('https://pousada.example/zh/detalhe?id=pkg-1</loc>');
  });
});

describe('hardening', () => {
  test('?tipo=constructor falls back to the generic products page', () => {
    const generic = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'pt-BR', pagePath: '/produtos', query: {} });
    const inherited = resolveSitePage({ bootstrap: bootstrapOf(), locale: 'pt-BR', pagePath: '/produtos', query: { tipo: 'constructor' } });
    expect(inherited.title).toBe(generic.title);
    expect(inherited.offers.map((offer) => offer.id)).toEqual(generic.offers.map((offer) => offer.id));
  });
});

describe('prerender failure', () => {
  test('a bootstrap the body renderer cannot read still serves the page, without the prerendered body', async () => {
    const malformed = { ...bootstrapOf(), company: { phone: '1', address: null } } as unknown as SiteBootstrap;
    expect(() => renderSiteBody({ page: resolveSitePage({ bootstrap: malformed, locale: 'pt-BR', pagePath: '/', query: {} }), bootstrap: malformed, locale: 'pt-BR' })).toThrow();
    const html = await serve('/', malformed);
    expect(html).toContain('<title>');
    expect(html).toContain('<div id="root"></div>');
  });
});
