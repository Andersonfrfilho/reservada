// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// E2E da Agenda do painel (spec 007, T1.8) em 1366, 1150, 768 e 375 px: grade (>= 640 px) ou lista por dia (celular),
// pré-reserva com contagem regressiva, confirmada, portal, bloqueio e feriado, dica em foco/toque, detalhe ao clicar, e medidas
// (sem rolagem horizontal, sem sobreposição, alvos >= 44 px no celular). Cria os dados com `make agenda-demo` e os remove no fim.
// Env: BASE_URL (http://localhost:4130), PLAYWRIGHT_DIR (pasta com node_modules/playwright), SHOTS_DIR (sem prints se vazio),
// TENANT (pousada-exemplo), DATABASE_URL (banco do servidor), OWNER_EMAIL, OWNER_PASSWORD. Código de saída 1 se algo falhar.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4130';
const TENANT = process.env.TENANT ?? 'pousada-exemplo';
const SHOTS_DIR = process.env.SHOTS_DIR ?? '';
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'dono@exemplo.local';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'exemplo-dev-2026';
const WIDTHS = [1366, 1150, 768, 375];
const PHONE_BREAKPOINT = 640;
const MINIMUM_TARGET_PX = 44;
const MINIMUM_GAP_PX = 4;
const MAXIMUM_MONTHS_TO_FIND_HOLIDAY = 3;
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'package.json'))('playwright');

let failures = 0;
function check(label, isOk, detail = '') {
  if (!isOk) failures += 1;
  console.log(`${isOk ? 'OK   ' : 'FALHA'} ${label}${detail ? ` — ${detail}` : ''}`);
}

function runFixture(isClear) {
  const target = ['agenda-demo', `TENANT=${TENANT}`, ...(isClear ? ['CLEAR=1'] : []), ...(process.env.DATABASE_URL ? [`DATABASE_URL=${process.env.DATABASE_URL}`] : [])];
  execFileSync('make', target, { cwd: ROOT, stdio: 'ignore' });
}

async function login(page) {
  await page.goto(`${BASE_URL}/painel/login`);
  await page.getByLabel(/e-?mail/i).fill(OWNER_EMAIL);
  await page.getByLabel(/senha/i).fill(OWNER_PASSWORD);
  await page.getByRole('button', { name: /entrar/i }).click();
  await page.waitForURL(/painel\/(?!login)/, { waitUntil: 'commit' });
}

async function measure(page) {
  return page.evaluate((gap) => {
    const rects = (selector) => [...document.querySelectorAll(selector)].map((element) => ({ text: element.textContent.trim().slice(0, 24), box: element.getBoundingClientRect() }));
    const touches = (a, b) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
    const overlapsIn = (items) => items.flatMap((first, index) => items.slice(index + 1).filter((second) => touches(first.box, second.box)).map((second) => `${first.text}|${second.text}`));
    const toolbar = rects('.rtl-toolbar button');
    const bars = rects('.rtl-bar').filter((bar) => bar.box.width > 0);
    const cards = rects('.rtl-card');
    const actionable = [...toolbar, ...cards];
    return {
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      timelineOverflow: Math.max(0, ...[...document.querySelectorAll('.rtl-root, .rtl-list')].map((element) => element.scrollWidth - element.clientWidth)),
      toolbarOverlaps: overlapsIn(toolbar),
      barOverlaps: bars.flatMap((first, index) => bars.slice(index + 1).filter((second) => first.box.left < second.box.right && second.box.left < first.box.right && first.box.top < second.box.bottom && second.box.top < first.box.bottom).map((second) => `${first.text}|${second.text}`)),
      smallTargets: actionable.filter((item) => item.box.height < 44 || item.box.width < 44).map((item) => `${item.text || 'ícone'} ${Math.round(item.box.width)}x${Math.round(item.box.height)}`),
      bars: bars.length, cards: cards.length, hasGrid: document.querySelectorAll('.rtl-grid').length > 0,
      legend: document.querySelector('.rtl-legend')?.textContent ?? '',
      countdown: document.querySelector('.rtl-countdown')?.textContent ?? '',
      statuses: ['hold', 'confirmed', 'portal', 'blocked'].filter((key) => document.querySelector(`.rtl-status--${key}`)),
    };
  }, MINIMUM_GAP_PX);
}

async function findHoliday(page) {
  for (let month = 0; month <= MAXIMUM_MONTHS_TO_FIND_HOLIDAY; month += 1) {
    if (await page.locator('[class*="rtl-marker--holiday"]').count() > 0) return true;
    await page.locator('.rtl-toolbar-nav button').last().click();
    await page.waitForTimeout(700);
  }
  return false;
}

async function checkWidth(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, hasTouch: width < PHONE_BREAKPOINT });
  const page = await context.newPage();
  const consoleProblems = [];
  await login(page);
  page.on('console', (message) => { if (message.type() === 'error') consoleProblems.push(message.text().slice(0, 160)); });
  await page.goto(`${BASE_URL}/painel/agenda`);
  await page.waitForSelector('.rtl-root');
  await page.waitForSelector('.rtl-countdown');
  const phone = width < PHONE_BREAKPOINT;
  const result = await measure(page);
  const tag = `${width}px:`;
  check(`${tag} ${phone ? 'lista por dia (sem grade)' : 'grade com barras (sem lista)'}`, phone ? !result.hasGrid && result.cards > 0 : result.hasGrid && result.bars >= 6);
  check(`${tag} legenda com as quatro situações`, ['Pré-reserva', 'Confirmada', 'Portal', 'Bloqueio'].every((text) => result.legend.includes(text)), result.legend);
  check(`${tag} pré-reserva mostra a contagem regressiva`, /expira em/.test(result.countdown), result.countdown);
  check(`${tag} pré-reserva, confirmada, portal e bloqueio aparecem`, result.statuses.length === 4, result.statuses.join(','));
  check(`${tag} página sem rolagem horizontal`, result.pageOverflow <= 0, `${result.pageOverflow}px`);
  check(`${tag} agenda sem estouro lateral (a grade rola por dentro)`, result.timelineOverflow <= 0 || !phone, `${result.timelineOverflow}px`);
  check(`${tag} botões da barra sem sobreposição nem encostar (folga ${MINIMUM_GAP_PX}px)`, result.toolbarOverlaps.length === 0, result.toolbarOverlaps.join(';'));
  check(`${tag} faixas do mesmo período não se sobrepõem`, result.barOverlaps.length === 0, result.barOverlaps.join(';'));
  if (phone) check(`${tag} alvos de toque >= ${MINIMUM_TARGET_PX}px`, result.smallTargets.length === 0, result.smallTargets.join(';'));
  if (!phone) {
    await page.locator('.rtl-bar').first().focus();
    await page.waitForTimeout(300);
    const tipText = await page.locator('.rtl-tooltip-bubble:visible').first().innerText().catch(() => '');
    check(`${tag} dica da faixa no foco do teclado`, tipText.length > 0, tipText.slice(0, 60));
  }
  if (SHOTS_DIR) { mkdirSync(SHOTS_DIR, { recursive: true }); await page.screenshot({ path: join(SHOTS_DIR, `agenda-${width}.png`), fullPage: true }); }
  check(`${tag} feriado marcado (até ${MAXIMUM_MONTHS_TO_FIND_HOLIDAY} meses à frente)`, await findHoliday(page));
  await page.getByRole('button', { name: /hoje/i }).click();
  await page.waitForTimeout(500);
  if (phone) await page.locator('.rtl-card').first().tap(); else await page.locator('.rtl-bar').first().click();
  const dialog = page.locator('dialog[aria-label^="Reserva G"]');
  const isOpen = await dialog.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  const dialogLabel = isOpen ? await dialog.first().getAttribute('aria-label') : 'sem diálogo';
  check(`${tag} ${phone ? 'tocar no cartão' : 'clicar na faixa'} abre o detalhe da reserva`, isOpen, dialogLabel ?? '');
  check(`${tag} sem erro no console`, consoleProblems.length === 0, consoleProblems.join(' | '));
  await context.close();
}

const browser = await chromium.launch();
try {
  runFixture(true);
  runFixture(false);
  for (const width of WIDTHS) await checkWidth(browser, width);
} finally {
  await browser.close();
  runFixture(true);
}
console.log(failures === 0 ? 'Agenda: tudo OK' : `Agenda: ${failures} falha(s)`);
process.exit(failures === 0 ? 0 : 1);
