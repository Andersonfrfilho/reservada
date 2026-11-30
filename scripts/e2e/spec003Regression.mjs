// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// E2E da T4.1 (spec 003): simulador -> pré-reserva -> painel -> área do hóspede. Roda contra uma API já no ar.
//   make build && (API em BASE_URL) && node scripts/e2e/spec003Regression.mjs
// Env: BASE_URL (http://localhost:4120), PLAYWRIGHT_DIR (pasta com node_modules/playwright), SHOTS_DIR (docs/shots-003),
//      OWNER_EMAIL, OWNER_PASSWORD, E2E_LODGING_PACKAGE, E2E_LODGING_PRICE (padrão: Pousada Exemplo). Verifica por texto/DOM/console/rede; screenshot só como prova final de 3 telas.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { checkProductSwitch, checkUserSwitch } from './switchChecks.mjs';
import { checkBrandSurfaces, checkBrandUpload, removeBrandUploads } from './brandChecks.mjs';
import { restoreCompanyMedia, saveCompanyMedia } from './companyMediaBackup.mjs';
import { checkTenantPhotos } from './photoChecks.mjs';
import { checkConcurrentRefresh } from './sessionChecks.mjs';
import { expectedRouteUrl, openLocationSettings, restoreLocation, setTestLocation } from './locationChecks.mjs';
import { checkChipTransition, checkPanelModal, checkPanelToast, checkReducedMotion, checkSiteOverlays, checkTabSlide } from './motionChecks.mjs';
import { checkLandingLayout, checkSingleWhatsAppButton } from './layoutChecks.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4120';
const SHOTS_DIR = process.env.SHOTS_DIR ?? 'docs/shots-003';
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'dono@exemplo.local';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'exemplo-dev-2026';
const LODGING_PACKAGE = process.env.E2E_LODGING_PACKAGE ?? 'Quarto Duplo';
const LODGING_PRICE = process.env.E2E_LODGING_PRICE ?? 'R$ 220,00';
const KNOWN_UNAUTHORIZED = ['/auth/refresh', '/guests/me'];
const requireFromPlaywright = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'package.json'));
const { chromium } = requireFromPlaywright('playwright');

const results = [];
const consoleProblems = [];
const runId = Date.now().toString().slice(-8);
const guestName = `Hospede E2E ${runId}`;
const guestEmail = `e2e-${runId}@example.test`;
const guestPhoneDigits = `3598${runId.slice(-7)}`;
const guestPhone = `(${guestPhoneDigits.slice(0, 2)}) ${guestPhoneDigits.slice(2, 7)}-${guestPhoneDigits.slice(7)}`;

function check(step, description, isOk, detail = '') {
  results.push({ step, description, isOk });
  console.log(`${isOk ? 'OK  ' : 'FALHA'} [${step}] ${description}${detail === '' ? '' : ` — ${detail}`}`);
  if (!isOk) process.exitCode = 1;
}

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const url = message.location().url ?? '';
    if (message.text().includes('401') && KNOWN_UNAUTHORIZED.some((path) => url.includes(path))) return;
    if (message.text().includes('404') && url.includes('/reservations/claim')) return;
    if (message.text().includes('415') && url.includes('/settings/brand/')) return;
    consoleProblems.push(`${label}: ${message.text()} (${url})`);
  });
  page.on('pageerror', (error) => consoleProblems.push(`${label}: pageerror ${error.message}`));
}

async function expectAdaFooter(page, step, screen) {
  const text = await page.locator('body').innerText();
  check(step, `rodapé da Ada em ${screen}`, text.includes('Ada Technology'));
}

async function typeAsContact(simulator, text) {
  await simulator.locator('textarea').fill(text);
  await simulator.locator('textarea').press('Enter');
}

async function tapLast(simulator, label) {
  const button = simulator.locator('button:visible').filter({ hasText: label }).last();
  await button.waitFor();
  await button.click();
}

async function openOwnerPanel(browser, contextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 }, ...contextOptions })).newPage();
  watch(page, 'painel');
  await page.goto(`${BASE_URL}/painel/login`);
  await expectAdaFooter(page, 'd', 'login do painel');
  await page.fill('input[type=email]', OWNER_EMAIL);
  await page.fill('input[type=password]', OWNER_PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL('**/conversas');
  return page;
}

async function stepA(page, shotsDir) {
  await page.getByText('Novo contato de teste').click();
  const simulator = page.locator('.cv-simulator-panel');
  await simulator.waitFor();
  check('a', 'simulador abre em tela dividida ao lado da lista', await page.locator('.cv-workspace-search').isVisible());
  await typeAsContact(simulator, 'oi');
  await simulator.getByRole('button', { name: 'Ver opções' }).click();
  await tapLast(simulator, 'Quartos');
  await simulator.getByText('Qual a data de entrada?').waitFor();
  check('a', 'a hospedagem pergunta datas e pessoas antes dos pacotes e avisa que a equipe confirma', (await simulator.innerText()).includes('A equipe confirma a disponibilidade'));
  await typeAsContact(simulator, '20/03/2027');
  await simulator.getByText('E a data de saída?').waitFor();
  await typeAsContact(simulator, '22/03/2027');
  await simulator.getByText('Quantas pessoas vêm?').last().waitFor();
  await typeAsContact(simulator, '2');
  await tapLast(simulator, 'Ver pacotes');
  await tapLast(simulator, LODGING_PACKAGE);
  await tapLast(simulator, 'Quero reservar');
  check('a', 'o pedido de reserva reaproveita datas e pessoas e o fim da hospedagem leva o link da vitrine', (await simulator.innerText()).includes('/produtos'));
  await simulator.getByText('Em nome de quem fica o pedido?').waitFor();
  await typeAsContact(simulator, guestName);
  await tapLast(simulator, 'Pular');
  await tapLast(simulator, 'Sem observação');
  await simulator.getByText('Resumo da reserva').waitFor();
  const summary = await simulator.innerText();
  check('a', 'resumo mostra pacote, datas, pessoas e valor', [LODGING_PACKAGE, '20/03/2027', '2 pessoas', `Diária a partir de ${LODGING_PRICE}`, 'valor final confirmado pela equipe'].every((part) => summary.includes(part)));
  await tapLast(simulator, 'Enviar pedido');
  await simulator.getByText('foi anotado').waitFor();
  const code = (await simulator.innerText()).match(/RES-[A-Z0-9]{5}/)?.[0];
  check('a', 'o código da pré-reserva aparece no chat', code !== undefined, code);
  const claimLink = (await simulator.innerText()).match(/https?:\/\/\S+\/conta\?vincular=[\w-]{40,}/)?.[0];
  check('a', 'a confirmação do robô traz o link para acompanhar a reserva no site', claimLink !== undefined && (await simulator.innerText()).includes('Crie sua conta no site'));
  await page.screenshot({ path: join(shotsDir, '1-conversa-com-codigo.png') });
  return { code, claimLink };
}

async function openReservation(page, code) {
  await page.getByRole('link', { name: 'Reservas' }).click();
  // The list is paged and the dev database keeps every run's reservations: find this one by its code.
  await page.locator('#f-search').fill(code);
  await page.getByRole('button', { name: new RegExp(code) }).first().click();
  await page.getByText(`Reserva ${code}`).waitFor();
}

async function stepB(page, code, shotsDir) {
  await openReservation(page, code);
  check('b', 'o pedido aparece como pré-reserva do canal WhatsApp', /Pré-reserva[\s\S]*WhatsApp/.test(await page.locator('main').innerText()));
  await expectAdaFooter(page, 'd', 'Reservas do painel');
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.getByText('Status atualizado.').waitFor();
  await checkPanelToast(page, check);
  await checkChipTransition(page, check);
  await page.getByRole('button', { name: 'Responder pelo WhatsApp' }).click();
  const suggestion = await page.locator('textarea').last().inputValue();
  check('b', 'a resposta sugerida cita o código e "confirmada"', suggestion.includes(code) && suggestion.includes('confirmada'));
  await page.getByRole('button', { name: 'Enviar pelo WhatsApp' }).click();
  await page.getByText(/enviada/i).first().waitFor();
  await page.screenshot({ path: join(shotsDir, '2-reserva-confirmada-no-painel.png') });
  await page.getByRole('link', { name: 'Ver conversa' }).or(page.getByRole('button', { name: 'Ver conversa' })).first().click();
  await page.waitForURL('**/conversas**');
  await page.getByText(new RegExp(`${code}[\\s\\S]*confirmada`)).first().waitFor();
  check('b', 'a mensagem de confirmação aparece na conversa', true);
  await expectAdaFooter(page, 'd', 'Conversas do painel');
}

async function stepC(browser, ownerPage, shotsDir, whatsapp) {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true })).newPage();
  await page.route('**/v1/public/*/site', (route) => route.continue({ headers: { ...route.request().headers(), 'cache-control': 'no-cache' } }));
  watch(page, 'site');
  await page.goto(`${BASE_URL}/conta`);
  await page.getByRole('heading', { name: 'Área do hóspede' }).waitFor();
  await expectAdaFooter(page, 'd', 'área do hóspede (login)');
  await page.getByRole('tab', { name: /Cadastr|Criar/i }).click();
  await page.fill('#register-name', guestName);
  await page.fill('#register-email', guestEmail);
  await page.fill('#register-phone', guestPhone);
  await page.fill('#register-password', 'e2e-senha-2026');
  await page.fill('#register-confirmation', 'e2e-senha-2026');
  await page.getByRole('button', { name: /Criar|Cadastrar/i }).last().click();
  await page.getByRole('heading', { name: 'Olá,' }).or(page.getByText('Olá,')).first().waitFor();
  check('c', 'hóspede se cadastra e entra na área', true, guestEmail.replace(/^.*@/, '***@'));
  await page.getByText('Você ainda não tem pedidos de reserva.').waitFor();
  check('c', 'conta nova não vê reserva alheia: lista vazia até usar o link do WhatsApp (A4.5)', true);
  await checkTabSlide(page, check);

  const claimCalls = [];
  page.on('response', (response) => { if (response.url().includes('/reservations')) claimCalls.push(`${response.request().method()} ${response.url().split('/v1/public/')[1]} ${response.status()}`); });
  const claimUrl = new URL(whatsapp.claimLink);
  await page.goto(`${BASE_URL}${claimUrl.pathname}${claimUrl.search}`);
  const whatsappCard = page.locator('article.stay-card', { hasText: whatsapp.code });
  await whatsappCard.waitFor().catch(async () => {
    throw new Error(`cartão ${whatsapp.code} não apareceu; tela: ${(await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 400)}; claim: ${JSON.stringify(claimCalls)}`);
  });
  check('c', 'link do WhatsApp com a conta logada liga a reserva e ela aparece na lista', true, whatsapp.code);
  check('c', 'o token sai da barra de endereço logo após a leitura', !page.url().includes('vincular'));
  await page.getByText(`Reserva ${whatsapp.code} ligada à sua conta.`).waitFor();
  await page.goto(`${BASE_URL}${claimUrl.pathname}${claimUrl.search}`);
  await page.getByText(/não vale mais/).waitFor();
  check('c', 'o mesmo link de novo é recusado (uso único)', true);

  await page.goto(`${BASE_URL}/produtos`);
  const notice = page.locator('.ann-dialog');
  await notice.waitFor({ timeout: 5000 }).catch(() => undefined);
  if (await notice.isVisible()) {
    await page.keyboard.press('Escape');
    await notice.waitFor({ state: 'hidden' });
    check('c', 'aviso do site aparece e fecha com Esc (A7.2)', true);
  }
  await page.getByRole('button', { name: 'Recusar' }).click();
  await page.getByRole('button', { name: /^Reservar$/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#checkIn').fill('2027-04-10');
  await dialog.locator('#checkOut').fill('2027-04-12');
  await dialog.locator('#guests').fill('2');
  await dialog.locator('#acceptsPrivacy').check();
  await dialog.getByRole('button', { name: /Enviar|Pedir|Reservar/i }).last().click();
  await dialog.getByText(/RES-[A-Z0-9]{5}/).first().waitFor();
  const siteCode = (await dialog.innerText()).match(/RES-[A-Z0-9]{5}/)?.[0];
  check('c', 'pré-reserva feita logado no site gera código', siteCode !== undefined, siteCode);

  await openReservation(ownerPage, siteCode);
  check('c', 'painel mostra o pedido do canal Site', /Pré-reserva[\s\S]*Site/.test(await ownerPage.locator('main').innerText()));
  await ownerPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await ownerPage.getByText('Status atualizado.').waitFor();

  await page.goto(`${BASE_URL}/conta`);
  const card = page.locator('article.stay-card', { hasText: siteCode });
  await card.waitFor();
  const cardText = await card.innerText();
  check('c', 'área do hóspede mostra a reserva Confirmada', cardText.includes('Confirmada'));
  check('c', 'contagem de dias até a estadia', /faltam \d+ dias|em \d+ dias/i.test(cardText), cardText.match(/(faltam|em) \d+ dias/i)?.[0]);
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Adicionar à agenda' }).click()]);
  const { createReadStream } = await import('node:fs');
  const icsPath = await download.path();
  let ics = '';
  for await (const chunk of createReadStream(icsPath)) ics += chunk;
  check('c', '.ics baixado é um calendário com a reserva, sem dado pessoal', ics.startsWith('BEGIN:VCALENDAR') && ics.includes(siteCode) && !ics.includes(guestName) && !ics.includes(guestEmail), download.suggestedFilename());
  check('c', 'sem localização configurada, "Como chegar" não aparece na reserva confirmada', (await card.getByRole('link', { name: 'Como chegar' }).count()) === 0);
  await page.goto(`${BASE_URL}/`);
  await page.waitForSelector('footer');
  await page.waitForLoadState('networkidle');
  check('c', 'sem localização configurada, o bloco "Como chegar" some da landing', (await page.locator('#como-chegar').count()) === 0);

  const previousLocation = await openLocationSettings(ownerPage, BASE_URL);
  try {
    await setTestLocation(ownerPage, check);
    await page.goto(`${BASE_URL}/conta`);
    const route = page.locator('article.stay-card', { hasText: siteCode }).getByRole('link', { name: 'Como chegar' });
    await route.waitFor();
    check('c', 'Como chegar abre a rota da localização do dono em nova aba', (await route.getAttribute('href')) === expectedRouteUrl() && (await route.getAttribute('target')) === '_blank', await route.getAttribute('href'));
    await page.goto(`${BASE_URL}/`);
    await page.locator('#como-chegar').waitFor();
    check('c', 'com localização, a landing mostra "Como chegar" com a rota do dono', (await page.locator('#como-chegar a.distance-route').getAttribute('href')) === expectedRouteUrl());
  } finally {
    await restoreLocation(ownerPage, previousLocation, check);
  }
  await page.goto(`${BASE_URL}/conta`);
  await expectAdaFooter(page, 'd', 'área do hóspede (reservas)');
  await page.screenshot({ path: join(shotsDir, '3-area-do-hospede.png') });

  await page.goto(`${BASE_URL}/`);
  await page.waitForSelector('footer');
  await expectAdaFooter(page, 'd', 'site (landing)');
}

// Scrolls the landing to the end in steps; every [data-reveal] must end visible (StrictMode ran the reveal effect twice and left half of them at opacity 0).
async function stepReveal(browser) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(`${BASE_URL}/`);
  await page.waitForSelector('footer');
  await page.waitForLoadState('networkidle');
  const total = await page.locator('[data-reveal]').count();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= height; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(900);
  const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((element) => getComputedStyle(element).opacity === '0').length);
  check('e', 'landing rolada até o fim: nenhum [data-reveal] fica com opacity 0', total > 0 && hidden === 0, `${total - hidden}/${total} visíveis`);
  await page.context().close();
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const owner = { email: OWNER_EMAIL, password: OWNER_PASSWORD };
  const savedMedia = await saveCompanyMedia(BASE_URL, owner);
  const browser = await chromium.launch();
  try {
    const ownerPage = await openOwnerPanel(browser);
    const whatsapp = await stepA(ownerPage, SHOTS_DIR);
    const { code } = whatsapp;
    await expectAdaFooter(ownerPage, 'd', 'Conversas com simulador');
    await stepB(ownerPage, code, SHOTS_DIR);
    await stepC(browser, ownerPage, SHOTS_DIR, whatsapp);
    await stepReveal(browser);
    await checkSiteOverlays(browser, BASE_URL, watch, check);
    await checkLandingLayout(browser, BASE_URL, check);
    await checkSingleWhatsAppButton(browser, BASE_URL, check);
    ownerPage.baseUrl = BASE_URL;
    await checkPanelModal(ownerPage, check);
    await checkConcurrentRefresh(ownerPage, BASE_URL, check);
    await checkUserSwitch(ownerPage, { baseUrl: BASE_URL, owner: { email: OWNER_EMAIL, password: OWNER_PASSWORD }, runId, isReduced: false }, check);
    await checkProductSwitch(ownerPage, BASE_URL, false, check);
    await checkBrandUpload(ownerPage, BASE_URL, check);
    await checkBrandSurfaces(browser, ownerPage, BASE_URL, check);
    await removeBrandUploads(ownerPage, BASE_URL);
    await checkTenantPhotos(browser, ownerPage, BASE_URL, check);
    await checkReducedMotion(browser, BASE_URL, openOwnerPanel, watch, check, async (reducedPanel) => {
      await checkUserSwitch(reducedPanel, { baseUrl: BASE_URL, owner: { email: OWNER_EMAIL, password: OWNER_PASSWORD }, runId: `${runId}r`, isReduced: true }, check);
      await checkProductSwitch(reducedPanel, BASE_URL, true, check);
    });
  } finally {
    await browser.close();
    await restoreCompanyMedia(BASE_URL, owner, savedMedia);
  }
  check('d', 'console sem erro novo', consoleProblems.length === 0, consoleProblems.join(' | '));
  console.log(`\n${results.filter((r) => r.isOk).length}/${results.length} verificações ok`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
