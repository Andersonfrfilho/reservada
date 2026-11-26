// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Verificações de movimento da spec 003 por medição (getComputedStyle e getAnimations), sem screenshot.
const STAGGER_STEP_MS = 80;

function animationNames(page, selector) {
  return page.evaluate((target) => [...(document.querySelector(target)?.getAnimations() ?? [])].map((animation) => animation.animationName), selector);
}

function computedAnimation(page, selector) {
  return page.evaluate((target) => {
    const style = getComputedStyle(document.querySelector(target));
    return { name: style.animationName, duration: style.animationDuration };
  }, selector);
}

export async function checkStagger(page, check) {
  await page.goto(`${page.baseUrl}/reservas/`);
  await page.waitForSelector('.availability-results.stagger-in > article');
  const measured = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.availability-results.stagger-in > *')];
    return {
      names: items.map((item) => getComputedStyle(item).animationName),
      delays: items.map((item) => Number.parseFloat(getComputedStyle(item).animationDelay) * 1000),
      running: items.filter((item) => item.getAnimations().length > 0).length,
    };
  });
  const isSlide = measured.names.length >= 2 && measured.names.every((name) => name === 'slide-in');
  const isAscending = measured.delays.every((delay, index) => index === 0 || delay >= (measured.delays[index - 1] ?? 0));
  check('m', 'resultados da landing entram em cascata (slide-in, atraso crescente)', isSlide && isAscending && measured.delays[1] === STAGGER_STEP_MS, `${measured.names.length} itens, atrasos ${measured.delays.join('/')} ms`);
  check('m', 'a animação de cascata está rodando ao aparecer', measured.running > 0, `${measured.running} em movimento`);
}

export async function checkTabSlide(page, check) {
  await page.getByRole('tab', { name: 'Perfil' }).click();
  const names = await animationNames(page, '[role="tabpanel"]');
  const { duration } = await computedAnimation(page, '[role="tabpanel"]');
  check('m', 'troca de aba da conta anima o painel (slide-in, 250 ms)', names.includes('slide-in') && duration === '0.25s', `${names.join(',')} ${duration}`);
}

export async function checkCopyToast(page, check) {
  await page.getByRole('button', { name: 'Copiar link' }).click();
  const toast = page.locator('.site-shell .toast');
  await toast.waitFor();
  const entering = await computedAnimation(page, '.site-shell .toast');
  check('m', 'toast "link copiado" aparece animado', entering.name === 'toast-rise', entering.name);
  await page.waitForSelector('.site-shell .toast.is-leaving');
  const leaving = await computedAnimation(page, '.site-shell .toast');
  check('m', 'toast "link copiado" sai animado antes de sumir', leaving.name === 'toast-sink', leaving.name);
  await toast.waitFor({ state: 'detached' });
  check('m', 'toast "link copiado" é removido depois da saída', true);
}

export async function checkSiteOverlays(browser, baseUrl, watch, check) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  watch(page, 'movimento');
  page.baseUrl = baseUrl;
  await checkStagger(page, check);
  const notice = page.locator('.ann-overlay');
  if (await notice.isVisible()) {
    await page.keyboard.press('Escape');
    const closing = await computedAnimation(page, '.ann-overlay.is-closing');
    check('m', 'aviso de inauguração sai com fade (150 ms)', closing.name === 'ann-fade-out' && closing.duration === '0.15s', `${closing.name} ${closing.duration}`);
    await notice.waitFor({ state: 'detached' });
  }
  const banner = await computedAnimation(page, '.cookie-banner');
  check('m', 'banner de cookies entra com animação (rise-in, 250 ms)', banner.name === 'rise-in' && banner.duration === '0.25s', `${banner.name} ${banner.duration}`);
  await page.getByRole('button', { name: 'Recusar' }).click();
  const closingBanner = await computedAnimation(page, '.cookie-banner.is-closing');
  check('m', 'banner de cookies sai com animação (150 ms)', closingBanner.name === 'fade-down-out' && closingBanner.duration === '0.15s', closingBanner.name);
  await page.locator('.cookie-banner').waitFor({ state: 'detached' });
  await checkCopyToast(page, check);
  await context.close();
}

export async function checkPanelToast(page, check) {
  const toast = page.locator('.toast', { hasText: 'Status atualizado.' });
  const entering = await computedAnimation(page, '.toast');
  check('m', 'toast do painel entra animado (toast-in, 250 ms)', entering.name === 'toast-in' && entering.duration === '0.25s', `${entering.name} ${entering.duration}`);
  await page.waitForSelector('.toast.is-leaving', { timeout: 8000 });
  const leaving = await computedAnimation(page, '.toast.is-leaving');
  check('m', 'toast do painel sai animado (toast-out, 150 ms)', leaving.name === 'toast-out' && leaving.duration === '0.15s', `${leaving.name} ${leaving.duration}`);
  await toast.waitFor({ state: 'detached' });
  check('m', 'toast do painel é removido depois da saída', true);
}

export async function checkChipTransition(page, check) {
  const transition = await page.evaluate(() => getComputedStyle(document.querySelector('.chip')).transitionProperty);
  check('m', 'chips de status têm transição de cor', transition.includes('background-color') && transition.includes('color'), transition);
}

export async function checkPanelModal(page, check) {
  await page.goto(`${page.baseUrl}/painel/reservas`);
  await page.getByRole('button', { name: 'Nova reserva' }).click();
  const running = await page.evaluate(() => document.getAnimations().map((animation) => `${animation.animationName}${animation.effect?.pseudoElement ?? ''}`));
  check('m', 'modal "Nova reserva" abre com sheet-up e fade do fundo', running.includes('sheet-up') && running.includes('fade-scrim::backdrop'), running.join(','));
  await page.keyboard.press('Escape');
}

export async function checkReducedMotion(browser, baseUrl, openOwnerPanel, watch, check) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const site = await context.newPage();
  watch(site, 'movimento-reduzido');
  await site.goto(`${baseUrl}/reservas/`);
  await site.waitForSelector('.availability-results');
  await site.waitForTimeout(1200);
  check('m', 'reducedMotion: landing sem nenhuma animação rodando', (await site.evaluate(() => document.getAnimations().length)) === 0);
  await site.getByRole('button', { name: 'Copiar link' }).click();
  await site.locator('.site-shell .toast').waitFor();
  check('m', 'reducedMotion: toast aparece sem animação', (await site.evaluate(() => document.getAnimations().length)) === 0);
  await site.locator('.site-shell .toast').waitFor({ state: 'detached', timeout: 4000 });
  await context.close();

  const panel = await openOwnerPanel(browser, { reducedMotion: 'reduce' });
  panel.baseUrl = baseUrl;
  await panel.goto(`${baseUrl}/painel/reservas`);
  await panel.getByRole('button', { name: 'Nova reserva' }).click();
  await panel.waitForSelector('dialog.modal[open]');
  check('m', 'reducedMotion: modal do painel abre sem animação rodando', (await panel.evaluate(() => document.getAnimations().length)) === 0);
  await panel.context().close();
}
