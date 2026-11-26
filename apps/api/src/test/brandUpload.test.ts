// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { count } from 'drizzle-orm';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { sanitizeSvg } from '@/modules/media/svgSafety';

import { buildPng } from './imageFixtures';
import { clearCompanyMedia, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PNG = buildPng({ width: 8, height: 8 });
const VALID_SVG = '<?xml version="1.0" encoding="UTF-8"?><!-- gerado --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" role="img" aria-label="Marca">'
  + '<defs><linearGradient id="g"><stop offset="0" stop-color="#123456"/></linearGradient></defs>'
  + '<path fill="url(#g)" d="M0 0 L10 0 L10 10 Z"/><text x="1" y="1">A &amp; B</text></svg>';
const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">';

const MALICIOUS_SVGS: Readonly<Record<string, string>> = {
  'elemento script': `${SVG_OPEN}<script>alert(1)</script></svg>`,
  'script em maiúsculas': `${SVG_OPEN}<SCRIPT>alert(1)</SCRIPT></svg>`,
  'script com prefixo de namespace': `${SVG_OPEN}<svg:script>alert(1)</svg:script></svg>`,
  'atributo on*': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
  'atributo on* em filho': `${SVG_OPEN}<path onclick="alert(1)" d="M0 0"/></svg>`,
  foreignObject: `${SVG_OPEN}<foreignObject><div>x</div></foreignObject></svg>`,
  'href javascript': `${SVG_OPEN}<a href="javascript:alert(1)"><path d="M0 0"/></a></svg>`,
  'use com href externo': `${SVG_OPEN}<use href="https://evil.example/a.svg#x"/></svg>`,
  'use com xlink:href de dados': `${SVG_OPEN}<use xlink:href="data:image/svg+xml;base64,AAAA"/></svg>`,
  'image externa': `${SVG_OPEN}<image href="https://evil.example/pixel.png"/></svg>`,
  DOCTYPE: '<!DOCTYPE svg [<!ENTITY x "y">]>' + `${SVG_OPEN}<text>&x;</text></svg>`,
  'entidade numérica que forma javascript:': `${SVG_OPEN}<path fill="&#106;avascript:alert(1)" d="M0 0"/></svg>`,
  CDATA: `${SVG_OPEN}<text><![CDATA[<script>alert(1)</script>]]></text></svg>`,
  'elemento style com import': `${SVG_OPEN}<style>@import url(https://evil.example/x.css);</style></svg>`,
  'style inline com url externa': `${SVG_OPEN}<path style="fill:url(https://evil.example/x)" d="M0 0"/></svg>`,
  'style inline com escape CSS': `${SVG_OPEN}<path style="fill:\\75rl(https://evil.example/x)" d="M0 0"/></svg>`,
  animate: `${SVG_OPEN}<animate attributeName="href" values="javascript:alert(1)"/></svg>`,
  'instrução de processamento': `<?xml-stylesheet href="https://evil.example/x.css"?>${SVG_OPEN}</svg>`,
  'comentário que esconde tag': `${SVG_OPEN}<sc<!-- -->ript>alert(1)</sc<!-- -->ript></svg>`,
  'duas raízes': `${SVG_OPEN}</svg>${SVG_OPEN}</svg>`,
  'raiz que não é svg': '<html xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></html>',
  'tags mal fechadas': `${SVG_OPEN}<g><path d="M0 0"/></svg>`,
  'atributo duplicado': `${SVG_OPEN}<path d="M0 0" d="M1 1"/></svg>`,
  'namespace trocado': '<svg xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 1 1"></svg>',
  'byte nulo': `${SVG_OPEN}<path d="M0\u00000"/></svg>`,
  'use apontando para grupo que contém use': `${SVG_OPEN}<g id="a"><use href="#b"/></g><path id="b" d="M0 0"/><use href="#a"/></svg>`,
  'use apontando para outro use': `${SVG_OPEN}<use id="a" href="#b"/><path id="b" d="M0 0"/><use href="#a"/></svg>`,
  'use que aponta para o próprio grupo': `${SVG_OPEN}<g id="a"><use href="#a"/></g></svg>`,
  'mais de 20 use': `${SVG_OPEN}<path id="p" d="M0 0"/>${'<use href="#p"/>'.repeat(21)}</svg>`,
};

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

function upload(params: { readonly slot: string; readonly bytes: Uint8Array | string; readonly token?: string; readonly filename?: string }) {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(params.bytes)], { type: 'image/png' }), params.filename ?? 'logo.png');
  return context.application.router.handle(new Request(`http://localhost/v1/settings/brand/${params.slot}`, {
    method: 'POST', body: form, headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
  }), 'ip');
}

async function bodyOf(response: Response | undefined): Promise<Record<string, unknown>> {
  return JSON.parse((await response?.text()) || '{}') as Record<string, unknown>;
}

async function fetchMedia(url: string): Promise<Response | undefined> {
  return context.application.router.handle(new Request(`http://localhost${url}`), 'ip');
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await clearCompanyMedia({ context, token: ownerToken });
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-marca@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-marca@teste.local', password }, ip: 'login-recepcao-marca' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('validador de SVG', () => {
  test('aceita um SVG simples e devolve o documento sem comentário nem declaração XML', () => {
    const safe = sanitizeSvg(new TextEncoder().encode(VALID_SVG));
    const text = new TextDecoder().decode(safe);
    expect(text.startsWith('<svg')).toBe(true);
    expect(text).not.toContain('gerado');
    expect(text).not.toContain('<?xml');
  });

  for (const [name, payload] of Object.entries(MALICIOUS_SVGS)) {
    test(`recusa: ${name}`, () => {
      expect(sanitizeSvg(new TextEncoder().encode(payload))).toBeUndefined();
    });
  }

  test('recusa bytes que não são UTF-8 válido', () => {
    expect(sanitizeSvg(new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0xff, 0xfe]))).toBeUndefined();
  });
});

describe('envio da marca pelo painel', () => {
  test('PNG enviado vira a imagem do slot, aparece no site público e é servido com o tipo detectado', async () => {
    const response = await upload({ slot: 'logo', bytes: PNG, token: ownerToken });
    expect(response?.status).toBe(200);
    const { logoUrl } = dataOf<{ logoUrl: string }>(await bodyOf(response));
    expect(logoUrl).toStartWith(`/v1/public/${SLUG}/media/`);
    expect((await fetchMedia(logoUrl))?.headers.get('content-type')).toBe('image/png');
    const site = dataOf<{ brand: { logoUrl: string; faviconUrl: string | null } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(site.brand.logoUrl).toBe(logoUrl);
    expect(site.brand.faviconUrl).toBeNull();
  });

  test('SVG válido é aceito e servido trancado (CSP com sandbox, inline, nosniff)', async () => {
    const response = await upload({ slot: 'mark', bytes: VALID_SVG, token: ownerToken, filename: 'marca.svg' });
    expect(response?.status).toBe(200);
    const served = await fetchMedia(dataOf<{ markUrl: string }>(await bodyOf(response)).markUrl);
    expect(served?.headers.get('content-type')).toBe('image/svg+xml');
    expect(served?.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(served?.headers.get('content-disposition')).toBe('inline');
    expect(served?.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await served?.text()).not.toContain('gerado');
  });

  test('cada payload malicioso é recusado com 415 e nada fica gravado no slot', async () => {
    for (const [name, payload] of Object.entries(MALICIOUS_SVGS)) {
      const response = await upload({ slot: 'light', bytes: payload, token: ownerToken, filename: 'x.svg' });
      expect({ name, status: response?.status }).toEqual({ name, status: 415 });
    }
    const brand = dataOf<{ lightUrl: string | null }>((await context.request({ method: 'GET', path: '/v1/settings/brand', token: ownerToken })).body);
    expect(brand.lightUrl).toBeNull();
  });

  test('tipo falsificado é recusado: HTML e GIF com nome e Content-Type de PNG', async () => {
    expect((await upload({ slot: 'logo', bytes: '<html><script>alert(1)</script></html>', token: ownerToken }))?.status).toBe(415);
    expect((await upload({ slot: 'logo', bytes: new TextEncoder().encode('GIF89a....'), token: ownerToken }))?.status).toBe(415);
  });

  test('imagem grande demais é recusada', async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    expect((await upload({ slot: 'logo', bytes: big, token: ownerToken }))?.status).toBe(400);
  });

  test('slot desconhecido é 404', async () => {
    expect((await upload({ slot: 'banner', bytes: PNG, token: ownerToken }))?.status).toBe(404);
  });

  test('recepção recebe 403 e quem não entrou recebe 401, no envio, na leitura e na remoção', async () => {
    expect((await upload({ slot: 'logo', bytes: PNG, token: frontDeskToken }))?.status).toBe(403);
    expect((await upload({ slot: 'logo', bytes: PNG }))?.status).toBe(401);
    expect((await context.request({ method: 'GET', path: '/v1/settings/brand', token: frontDeskToken })).status).toBe(403);
    expect((await context.request({ method: 'DELETE', path: '/v1/settings/brand/logo', token: frontDeskToken })).status).toBe(403);
  });

  test('trocar a imagem apaga a anterior; remover volta ao padrão; salvar o formulário do site preserva a marca', async () => {
    const first = dataOf<{ faviconUrl: string }>(await bodyOf(await upload({ slot: 'favicon', bytes: PNG, token: ownerToken })));
    const second = dataOf<{ faviconUrl: string }>(await bodyOf(await upload({ slot: 'favicon', bytes: buildPng({ width: 8, height: 8, marker: 9 }), token: ownerToken })));
    expect(second.faviconUrl).not.toBe(first.faviconUrl);
    expect((await fetchMedia(first.faviconUrl))?.status).toBe(404);
    expect((await fetchMedia(second.faviconUrl))?.status).toBe(200);

    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    const { brand: _brand, ...form } = settings;
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form })).status).toBe(200);
    const afterSave = dataOf<{ faviconUrl: string }>((await context.request({ method: 'GET', path: '/v1/settings/brand', token: ownerToken })).body);
    expect(afterSave.faviconUrl).toBe(second.faviconUrl);

    const cleared = dataOf<{ faviconUrl: string | null }>((await context.request({ method: 'DELETE', path: '/v1/settings/brand/favicon', token: ownerToken })).body);
    expect(cleared.faviconUrl).toBeNull();
    expect((await fetchMedia(second.faviconUrl))?.status).toBe(404);
  });
});

describe('use no SVG', () => {
  test('até 20 use apontando para formas simples é aceito', () => {
    const svg = `${SVG_OPEN}<defs><path id="p" d="M0 0 L1 1"/></defs>${'<use href="#p"/>'.repeat(20)}</svg>`;
    expect(sanitizeSvg(new TextEncoder().encode(svg))).toBeDefined();
  });
});

describe('dimensões e concorrência no envio da marca', () => {
  test('imagem com cabeçalho forjado gigante é recusada com 413 e nada fica gravado', async () => {
    const before = await countMedia();
    const response = await upload({ slot: 'logo', bytes: buildPng({ width: 65_535, height: 65_535 }), token: ownerToken });
    expect(response?.status).toBe(413);
    expect(((await bodyOf(response)) as { error: { code: string } }).error.code).toBe('IMAGE_DIMENSIONS_NOT_ALLOWED');
    expect(await countMedia()).toBe(before);
  });

  async function countMedia(): Promise<number> {
    const [row] = await database.select({ total: count() }).from(productImages);
    return row?.total ?? 0;
  }

  test('dois envios simultâneos em slots diferentes ficam os dois, sem mídia órfã', async () => {
    await context.request({ method: 'DELETE', path: '/v1/settings/brand/logo', token: ownerToken });
    await context.request({ method: 'DELETE', path: '/v1/settings/brand/mark', token: ownerToken });
    const before = await countMedia();
    const [first, second] = await Promise.all([
      upload({ slot: 'logo', bytes: buildPng({ width: 8, height: 8, marker: 21 }), token: ownerToken }),
      upload({ slot: 'mark', bytes: buildPng({ width: 8, height: 8, marker: 22 }), token: ownerToken }),
    ]);
    expect([first?.status, second?.status]).toEqual([200, 200]);
    const brand = dataOf<{ logoUrl: string | null; markUrl: string | null }>((await context.request({ method: 'GET', path: '/v1/settings/brand', token: ownerToken })).body);
    expect(brand.logoUrl).not.toBeNull();
    expect(brand.markUrl).not.toBeNull();
    expect(await countMedia()).toBe(before + 2);
  });

  test('dois envios simultâneos no mesmo slot deixam uma imagem só, sem órfã', async () => {
    const before = await countMedia();
    const results = await Promise.all([31, 32, 33].map((marker) => upload({ slot: 'light', bytes: buildPng({ width: 8, height: 8, marker }), token: ownerToken })));
    expect(results.map((response) => response?.status)).toEqual([200, 200, 200]);
    expect(await countMedia()).toBe(before + 1);
  });
});

