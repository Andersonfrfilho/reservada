// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Geometria da landing (hero e cartão de disponibilidade no mesmo contêiner) e um único botão de WhatsApp.
const WIDTHS = [375, 768, 1280, 1600];
const TOLERANCE_PX = 1;
const WIDE_LAYOUT_MIN_WIDTH = 1024;

async function measure(page) {
  return page.evaluate(() => {
    const rectOf = (selector) => document.querySelector(selector)?.getBoundingClientRect();
    const title = rectOf('.hero h1');
    const card = rectOf('.availability');
    const logo = rectOf('.hero-logo');
    const isLogoShown = Boolean(logo) && getComputedStyle(document.querySelector('.hero-logo')).display !== 'none';
    return {
      titleLeft: title?.left, cardLeft: card?.left, cardRight: card?.right,
      logoRight: isLogoShown ? logo.right : undefined,
      hasHorizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
}

export async function checkLandingLayout(browser, baseUrl, check) {
  for (const width of WIDTHS) {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
    await page.goto(`${baseUrl}/`);
    await page.waitForSelector('.availability');
    await page.waitForTimeout(1200);
    const box = await measure(page);
    const isAligned = Math.abs(box.titleLeft - box.cardLeft) <= TOLERANCE_PX;
    check('n', `${width}px: borda esquerda do título do hero == borda do cartão de datas`, isAligned, `título ${box.titleLeft} cartão ${box.cardLeft}`);
    if (width >= WIDE_LAYOUT_MIN_WIDTH) {
      const isLogoAligned = box.logoRight !== undefined && Math.abs(box.logoRight - box.cardRight) <= TOLERANCE_PX;
      check('n', `${width}px: logo do hero encosta na borda direita do cartão`, isLogoAligned, `logo ${box.logoRight} cartão ${box.cardRight}`);
    }
    if (width === WIDTHS[0]) check('n', '375px: sem scroll horizontal', !box.hasHorizontalScroll);
    await page.context().close();
  }
}

export async function checkSingleWhatsAppButton(browser, baseUrl, check) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${baseUrl}/`);
  await page.waitForSelector('.hero');
  const { data: config } = await (await fetch(`${baseUrl}/v1/public/site-config`)).json();
  const { data: site } = await (await fetch(`${baseUrl}/v1/public/${config.tenantSlug}/site`)).json();
  const expectedButtons = site.socialLinks?.whatsapp ? 1 : 0;
  if (expectedButtons === 1) await page.waitForSelector('a[aria-label="Falar no WhatsApp"]', { timeout: 5000 }).catch(() => undefined);
  const labelled = await page.locator('a[aria-label="Falar no WhatsApp"]').count();
  const oldChatButtons = await page.locator('.chat-fab, a:has-text("Conversar")').count();
  check('n', 'landing: um único botão "Falar no WhatsApp" (só com WhatsApp configurado) e nenhum botão de conversa antigo', labelled === expectedButtons && oldChatButtons === 0, `whatsapp=${labelled} antigos=${oldChatButtons}`);
  await page.context().close();
}
