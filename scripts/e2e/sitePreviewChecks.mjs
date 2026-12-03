// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Prévia do site (Painel > Site): cada seção editável leva a prévia até ela e a destaca; salvar, soltar o foco e trocar de página não a levam ao topo.
// Env: BASE_URL (http://localhost:4120), PLAYWRIGHT_DIR (pasta que contém node_modules/playwright), OWNER_EMAIL, OWNER_PASSWORD, SHOTS_DIR (docs/shots-007).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4120';
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'dono@reservada.local';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'reservada-dev-2026';
const SHOTS_DIR = process.env.SHOTS_DIR ?? 'docs/shots-007';
const SETTLE_MS = 1300;
const SCROLL_TOLERANCE_PX = 4;
const requireFromPlaywright = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'package.json'));
const { chromium } = requireFromPlaywright('playwright');

const results = [];
function check(description, isOk, detail = '') {
  results.push(isOk);
  console.log(`${isOk ? 'OK   ' : 'FALHA'} ${description}${detail ? ` — ${detail}` : ''}`);
}

async function login(page) {
  await page.goto(`${BASE_URL}/painel/login`);
  await page.fill('input[type=email]', OWNER_EMAIL);
  await page.fill('input[type=password]', OWNER_PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL('**/conversas');
}

async function previewFrame(page) {
  await page.waitForSelector('iframe.site-preview-frame');
  const handle = await page.$('iframe.site-preview-frame');
  const frame = await handle.contentFrame();
  await frame.waitForSelector('.hero', { timeout: 15000 });
  await page.waitForTimeout(SETTLE_MS);
  return frame;
}

const scrollOf = (frame) => frame.evaluate(() => Math.round(window.scrollY));

function measureSection(frame, key) {
  return frame.evaluate((field) => {
    const elements = [...document.querySelectorAll(`[data-preview-field="${field}"]`)];
    const element = elements.find((candidate) => candidate.getClientRects().length > 0) ?? elements[0];
    if (!element) return undefined;
    const box = element.getBoundingClientRect();
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), viewport: window.innerHeight, isActive: element.classList.contains('preview-active') };
  }, key);
}

// A seção "se vê" quando cabe na janela, ou, sendo maior que ela, quando ocupa a janela inteira a partir do topo.
const isShown = (box) => (box.bottom - box.top > box.viewport ? box.top <= box.viewport * 0.5 && box.bottom >= box.viewport * 0.5 : box.top >= -1 && box.bottom <= box.viewport + 1);

async function focusSection(page, key) {
  const section = page.locator(`.site-column [data-preview-field="${key}"]`).first();
  const tag = await section.evaluate((element) => element.tagName);
  const target = ['INPUT', 'TEXTAREA', 'BUTTON'].includes(tag) ? section : section.locator('input:not([type=file]), textarea, button:not(:disabled)').first();
  await target.focus();
  await page.waitForTimeout(SETTLE_MS);
}

async function takeShots(browser, width) {
  const page = await (await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } })).newPage();
  await login(page);
  await page.goto(`${BASE_URL}/painel/site`);
  if (width === 375) {
    await page.waitForSelector('.site-preview-open');
    await page.click('.site-preview-open');
  }
  const frame = await previewFrame(page);
  await focusSection(page, 'photos.gallery');
  const box = await measureSection(frame, 'photos.gallery');
  check(`${width}px: a prévia mostra a Galeria destacada`, Boolean(box) && isShown(box) && box.isActive, JSON.stringify(box));
  check(`${width}px: sem rolagem horizontal na página`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await page.screenshot({ path: join(SHOTS_DIR, `previa-galeria-${width}.png`) });
  await page.context().close();
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const problems = [];
  page.on('console', (message) => { if (message.type() === 'error') { if (!/\b(401|404)\b/.test(message.text())) problems.push(message.text()); }; });
  page.on('response', (response) => { if (response.status() === 404) problems.push(`404 ${response.url()}`); });
  page.on('pageerror', (error) => problems.push(error.message));
  await login(page);
  await page.goto(`${BASE_URL}/painel/site`);
  let frame = await previewFrame(page);

  const keys = await page.$$eval('.site-column [data-preview-field]', (elements) => [...new Set(elements.map((element) => element.dataset.previewField))]);
  console.log(`seções do formulário: ${keys.join(', ')}`);
  check('Fotos tem uma chave para a Abertura e outra para a Galeria', keys.includes('photos.hero') && keys.includes('photos.gallery'));

  for (const key of keys) {
    const before = await measureSection(frame, key);
    if (!before) {
      console.log(`INFO  ${key}: sem elemento no site agora (seção vazia ou modal) — não medida`);
      continue;
    }
    await focusSection(page, key);
    const after = await measureSection(frame, key);
    check(`${key}: a prévia mostra a seção`, isShown(after), `top ${after.top} bottom ${after.bottom} janela ${after.viewport}`);
    check(`${key}: a seção está destacada`, after.isActive);
  }

  const gallery = await measureSection(frame, 'photos.gallery');
  if (gallery) {
    await focusSection(page, 'photos.gallery');
    const beforeScroll = await scrollOf(frame);
    check('Galeria: a prévia não ficou no topo', beforeScroll > 200, `rolagem ${beforeScroll}`);

    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForTimeout(SETTLE_MS);
    check('soltar o foco não leva a prévia ao topo', Math.abs((await scrollOf(frame)) - beforeScroll) <= SCROLL_TOLERANCE_PX);

    await page.locator('header a, .page-header a, a').first().focus();
    await page.waitForTimeout(SETTLE_MS);
    check('o foco indo para fora do formulário (janela de foto, cabeçalho) não move a prévia', Math.abs((await scrollOf(frame)) - beforeScroll) <= SCROLL_TOLERANCE_PX);

    const siteRequests = [];
    page.on('request', (request) => { if (/\/v1\/public\/[^/]+\/site$/.test(new URL(request.url()).pathname)) siteRequests.push(request.url()); });
    const loadedAt = await frame.evaluate(() => performance.timeOrigin);
    await page.evaluate(() => document.querySelector('iframe.site-preview-frame').contentWindow.postMessage({ source: 'ada-site-preview:host', version: 1, message: { type: 'refresh' } }, window.location.origin));
    await page.waitForTimeout(SETTLE_MS);
    check('pedido de recarga busca o site de novo sem recarregar a página nem mexer na rolagem', siteRequests.length === 1 && (await frame.evaluate(() => performance.timeOrigin)) === loadedAt && Math.abs((await scrollOf(frame)) - beforeScroll) <= SCROLL_TOLERANCE_PX, `pedidos ${siteRequests.length}`);

    await page.click('.sticky-save button');
    await page.waitForSelector('[role=status]:has-text("salvas"), .toast:has-text("salvas")', { timeout: 8000 }).catch(() => undefined);
    await page.waitForTimeout(SETTLE_MS);
    const afterSave = await scrollOf(frame);
    check('salvar mantém a rolagem da prévia', Math.abs(afterSave - beforeScroll) <= SCROLL_TOLERANCE_PX, `antes ${beforeScroll} depois ${afterSave}`);
    check('salvar mantém o destaque', (await measureSection(frame, 'photos.gallery')).isActive);

    await page.click('a[href="/painel/empresa"], nav a:has-text("Empresa")');
    await page.waitForURL('**/empresa**');
    await page.click('a[href="/painel/site"], nav a:has-text("Site")');
    await page.waitForURL('**/site');
    frame = await previewFrame(page);
    const restored = await scrollOf(frame);
    check('trocar de página e voltar devolve a rolagem da prévia', Math.abs(restored - beforeScroll) <= SCROLL_TOLERANCE_PX * 3, `antes ${beforeScroll} depois ${restored}`);
      }

  const tablet = page.locator('.site-preview-toggle button:has-text("Tablet")');
  check('seletor tem Computador, Tablet e Celular', (await page.locator('.site-preview-toggle button').count()) === 3);
  await tablet.click();
  const width = await page.$eval('iframe.site-preview-frame', (element) => element.style.width);
  check('Tablet usa 768 px', width === '768px', width);

  await page.close();
  for (const width of [1366, 375]) await takeShots(browser, width);
  check('console sem erros', problems.length === 0, problems.slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter((isOk) => !isOk).length;
  console.log(`\n${results.length - failed}/${results.length} verificações ok`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => { console.error(error); process.exit(1); });
