// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Tela de conversa em tamanhos de notebook: a conversa tem altura útil e o campo de resposta (ou o aviso da janela) fica visível sem rolar a página.
// Env: BASE_URL (http://localhost:4120), PLAYWRIGHT_DIR (pasta que contém node_modules/playwright ou playwright-core), CHROME_PATH (opcional),
// OWNER_EMAIL, OWNER_PASSWORD, CONVERSATION_ID (opcional: uma conversa com a janela de 24 h aberta, para medir o campo de resposta de verdade).
import { createRequire } from 'node:module';
import { join } from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4120';
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'dono@reservada.local';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'reservada-dev-2026';
const SETTLE_MS = 2500;
const MINIMUM_TRANSCRIPT_PX = 140;
// On a notebook the messages are the point of the screen: at least this share of the window height.
const MINIMUM_NOTEBOOK_TRANSCRIPT_SHARE = 0.45;
const NOTEBOOK_MAX_HEIGHT = 820;
// Below this (browser zoom) only the usable height and the reply field are required.
const NOTEBOOK_MIN_HEIGHT = 560;
// Notebook 1366×768 and 1280×720 with the browser bars and the Windows taskbar, a large screen, and the browser at 125 % zoom.
const VIEWPORTS = [
  { width: 1366, height: 577 }, { width: 1366, height: 625 }, { width: 1280, height: 600 }, { width: 1366, height: 768 }, { width: 1920, height: 950 }, { width: 1093, height: 520 },
];
const requireFromPlaywright = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'package.json'));
const { chromium } = (() => { try { return requireFromPlaywright('playwright'); } catch { return requireFromPlaywright('playwright-core'); } })();

const results = [];
function check(description, isOk, detail = '') {
  results.push(isOk);
  console.log(`${isOk ? 'OK   ' : 'FALHA'} ${description}${detail ? ` — ${detail}` : ''}`);
}

async function openConversation(page) {
  await page.goto(`${BASE_URL}/painel/login`);
  await page.fill('input[type=email]', OWNER_EMAIL);
  await page.fill('input[type=password]', OWNER_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(SETTLE_MS);
  const conversationId = process.env.CONVERSATION_ID;
  await page.goto(`${BASE_URL}/painel/conversas${conversationId ? `/${conversationId}` : ''}`);
  await page.waitForTimeout(SETTLE_MS);
  if (!conversationId) await page.locator('.cv-row button').first().click();
  await page.waitForTimeout(SETTLE_MS);
}

const measure = (page) => page.evaluate(() => {
  const pane = document.querySelector('.cv-workspace-pane');
  const transcript = document.querySelector('.cv-workspace-transcript');
  if (!pane || !transcript) return undefined;
  const reply = pane.lastElementChild.getBoundingClientRect();
  const visibleBottom = Math.min(pane.getBoundingClientRect().bottom, window.innerHeight);
  const chips = document.querySelector('.cv-workspace-chips');
  const chipsOverflow = chips ? chips.scrollWidth - chips.clientWidth : 0;
  const pageOverflow = document.documentElement.scrollHeight - window.innerHeight;
  return { pageOverflow, chipsOverflow, transcriptHeight: Math.round(transcript.getBoundingClientRect().height), replyBottom: Math.round(reply.bottom), visibleBottom: Math.round(visibleBottom) };
});

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const viewport of VIEWPORTS) {
  const page = await browser.newPage({ viewport });
  await openConversation(page);
  const size = `${viewport.width}×${viewport.height}`;
  const metrics = await measure(page);
  if (!metrics) { check(`${size}: conversa aberta`, false, 'painel da conversa não encontrado'); await page.close(); continue; }
  check(`${size}: conversa com altura útil`, metrics.transcriptHeight >= MINIMUM_TRANSCRIPT_PX, `${metrics.transcriptHeight}px`);
  if (viewport.height <= NOTEBOOK_MAX_HEIGHT && viewport.height >= NOTEBOOK_MIN_HEIGHT) {
    const share = metrics.transcriptHeight / viewport.height;
    check(`${size}: mensagens ocupam a tela`, share >= MINIMUM_NOTEBOOK_TRANSCRIPT_SHARE, `${Math.round(share * 100)}% da altura`);
  }
  check(`${size}: página sem rolagem própria`, metrics.pageOverflow <= 1, `${metrics.pageOverflow}px a mais`);
  check(`${size}: filtros da lista cabem na coluna`, metrics.chipsOverflow <= 1, `${metrics.chipsOverflow}px sobrando`);
  check(`${size}: campo de resposta visível`, metrics.replyBottom <= metrics.visibleBottom + 1, `fim ${metrics.replyBottom}px, visível até ${metrics.visibleBottom}px`);
  await page.close();
}
await browser.close();
const failures = results.filter((isOk) => !isOk).length;
console.log(failures === 0 ? 'Tudo certo.' : `${failures} falha(s).`);
process.exit(failures === 0 ? 0 : 1);
