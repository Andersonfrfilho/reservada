// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Marca da empresa: o dono envia pelo painel (Site → Marca) e a imagem aparece; "Usar padrão" devolve a marca do sistema.
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SAFE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#0d4a4c" d="M0 0h10v10H0z"/></svg>';
const UNSAFE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>';

async function openBrandSection(ownerPage, baseUrl) {
  await ownerPage.goto(`${baseUrl}/painel/empresa#marca`);
  await ownerPage.getByRole('heading', { name: 'Marca', exact: true }).waitFor();
}

export async function checkBrandUpload(ownerPage, baseUrl, check) {
  await openBrandSection(ownerPage, baseUrl);
  await ownerPage.getByLabel('Enviar Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG_1X1 });
  await ownerPage.getByText('Imagem enviada.').waitFor();
  const image = ownerPage.getByAltText('Logo atual');
  await image.waitFor();
  const source = (await image.getAttribute('src')) ?? '';
  check('m', 'painel: logo enviado aparece na seção Marca, servido pela rota pública de mídia', /\/v1\/public\/[^/]+\/media\/[0-9a-f-]{36}$/.test(source), source);

  await ownerPage.getByLabel('Enviar Símbolo').setInputFiles({ name: 'marca.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(UNSAFE_SVG) });
  const rejected = await ownerPage.getByText(/SVG simples \(sem scripts/).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  check('m', 'painel: SVG com script é recusado com mensagem', rejected);

  await ownerPage.getByLabel('Enviar Símbolo').setInputFiles({ name: 'marca.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SAFE_SVG) });
  await ownerPage.getByAltText('Símbolo atual').waitFor();
  check('m', 'painel: SVG simples é aceito', true);
}

export async function removeBrandUploads(ownerPage, baseUrl) {
  await openBrandSection(ownerPage, baseUrl);
  for (const label of ['Logo atual', 'Símbolo atual']) {
    const image = ownerPage.getByAltText(label);
    if (await image.count() === 0) continue;
    await ownerPage.locator('.brand-slot', { has: image }).getByRole('button', { name: 'Usar padrão' }).click();
    await image.waitFor({ state: 'detached' });
  }
}

async function readPublicData(baseUrl) {
  const config = (await (await fetch(`${baseUrl}/v1/public/site-config`)).json()).data;
  const site = (await (await fetch(`${baseUrl}/v1/public/${config.tenantSlug}/site`)).json()).data;
  return { config, site };
}

async function openWithoutSiteConfig(browser, url) {
  const page = await (await browser.newContext()).newPage();
  await page.route('**/v1/public/site-config', (route) => route.abort());
  await page.goto(url);
  await page.waitForTimeout(800);
  return page;
}

async function checkFallbackBrand(browser, baseUrl, check) {
  const site = await openWithoutSiteConfig(browser, `${baseUrl}/`);
  const siteMark = (await site.locator('img.logo-mark').first().getAttribute('src')) ?? '';
  check('m', 'site sem dados da empresa: título "Reservada" e marca padrão (nunca vazio, nunca de outro cliente)', (await site.title()) === 'Reservada' && siteMark.endsWith('/logo-mark.svg'), `${await site.title()} ${siteMark}`);
  await site.context().close();
  const panel = await openWithoutSiteConfig(browser, `${baseUrl}/painel/login`);
  const panelLogo = panel.locator('.login-card img').first();
  check('m', 'painel sem dados da empresa: título "Painel — Reservada", logo padrão e alt "Reservada"',
    (await panel.title()) === 'Painel — Reservada' && ((await panelLogo.getAttribute('src')) ?? '').endsWith('/painel/assets/logo.svg') && (await panelLogo.getAttribute('alt')) === 'Reservada');
  await panel.context().close();
}

async function checkConfiguredBrand(browser, ownerPage, baseUrl, check) {
  const { config, site } = await readPublicData(baseUrl);
  const mediaPattern = new RegExp(`^/v1/public/${config.tenantSlug}/media/[0-9a-f-]{36}$`);
  check('m', 'endpoint público devolve as URLs da marca enviada', mediaPattern.test(site.brand.logoUrl ?? '') && mediaPattern.test(site.brand.markUrl ?? ''), JSON.stringify(site.brand));

  const sitePage = await (await browser.newContext()).newPage();
  await sitePage.goto(`${baseUrl}/`);
  await sitePage.waitForSelector('img.logo-mark[src*="/media/"]');
  check('m', 'site: logo da empresa no topo e título com o nome da empresa', (await sitePage.title()).includes(site.name), await sitePage.title());
  const siteBanner = sitePage.locator('[data-testid="environment-banner"]');
  check('m', 'site fora de produção: faixa de ambiente no topo (role=status) e nenhum selo 🚧 nos logos',
    (await siteBanner.count()) === 1 && (await siteBanner.getAttribute('role')) === 'status' && (await siteBanner.innerText()).includes('Ambiente de') && (await sitePage.locator('[data-testid="staging-badge"]').count()) === 0, await siteBanner.innerText());
  await sitePage.context().close();

  const panelPage = await ownerPage.context().newPage();
  await panelPage.goto(`${baseUrl}/painel/site`);
  await panelPage.waitForSelector('.tenant-mark[src*="/media/"]');
  check('m', 'painel: símbolo da empresa no cabeçalho, título com o nome, faixa de ambiente e sem selo 🚧', (await panelPage.title()) === `Painel — ${site.name}` && (await panelPage.locator('[data-testid="environment-banner"]').count()) === 1 && (await panelPage.locator('[data-testid="staging-badge"]').count()) === 0, await panelPage.title());
  await panelPage.close();

  const favicon = await (await fetch(`${baseUrl}/favicon.svg`)).text();
  check('m', 'favicon: sempre o da empresa ou o padrão, nunca gerado com o 🚧', !favicon.includes('🚧') && !favicon.includes('<image'));
  const markedFavicon = await (await fetch(`${baseUrl}/favicon-staging.svg`)).text();
  check('m', 'favicon fora de produção: variante com a marca da empresa e o 🚧 no canto, no site e no painel', markedFavicon.includes('<image') && markedFavicon.includes('translate(4 70)') && (await fetch(`${baseUrl}/painel/apple-touch-icon-staging.png`)).status === 200);
}

async function checkProductionHidesBadge(browser, baseUrl, check) {
  const page = await (await browser.newContext()).newPage();
  await page.route('**/v1/public/site-config', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { data: { ...body.data, environment: 'production' } } });
  });
  await page.goto(`${baseUrl}/`);
  await page.waitForSelector('img.logo-mark');
  await page.waitForTimeout(500);
  check('m', 'site em produção: sem faixa de ambiente, sem selo 🚧 e favicon da empresa intacto', (await page.locator('[data-testid="environment-banner"]').count()) === 0 && (await page.locator('link[rel="icon"]').first().getAttribute('href') ?? '').includes('staging') === false && (await page.locator('[data-testid="staging-badge"]').count()) === 0);
  await page.context().close();
}

export async function checkBrandSurfaces(browser, ownerPage, baseUrl, check) {
  await checkFallbackBrand(browser, baseUrl, check);
  await checkConfiguredBrand(browser, ownerPage, baseUrl, check);
  await checkProductionHidesBadge(browser, baseUrl, check);
}
