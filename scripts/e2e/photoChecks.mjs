// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Fotos da empresa: sem fotos o site não mostra foto de ninguém; as enviadas no painel (Site → Fotos) aparecem na landing.
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photoFile = (marker) => ({ name: `foto-${marker}.png`, mimeType: 'image/png', buffer: Buffer.concat([PNG_1X1, Buffer.from([marker])]) });

async function readLandingPhotos(browser, baseUrl) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${baseUrl}/reservas/`);
  await page.waitForSelector('footer');
  await page.waitForTimeout(600);
  const result = {
    heroSources: await page.locator('img.hero-photo').evaluateAll((images) => images.map((image) => image.getAttribute('src'))),
    galleryItems: await page.locator('.section-gallery .gallery-item').count(),
    hasGallerySection: (await page.locator('.section-gallery').count()) > 0,
    hasForeignPhoto: (await page.locator('img[src*="/photos/"]').count()) > 0,
  };
  await page.context().close();
  return result;
}

async function openPhotosCard(ownerPage, baseUrl) {
  await ownerPage.goto(`${baseUrl}/painel/site`);
  await ownerPage.getByRole('heading', { name: 'Fotos', exact: true }).waitFor();
}

async function removeAllPhotos(ownerPage, baseUrl) {
  await openPhotosCard(ownerPage, baseUrl);
  const removeButtons = ownerPage.locator('button[aria-label^="Remover "]');
  for (let guard = 0; guard < 12; guard += 1) {
    const before = await removeButtons.count();
    if (before === 0) return;
    await removeButtons.first().click();
    await ownerPage.waitForFunction((count) => document.querySelectorAll('button[aria-label^="Remover "]').length < count, before);
  }
}

export async function checkTenantPhotos(browser, ownerPage, baseUrl, check) {
  await removeAllPhotos(ownerPage, baseUrl);
  const empty = await readLandingPhotos(browser, baseUrl);
  check('f', 'site sem fotos configuradas: sem foto de abertura, sem galeria e sem foto de outro cliente', empty.heroSources.length === 0 && !empty.hasGallerySection && !empty.hasForeignPhoto, JSON.stringify(empty));

  await openPhotosCard(ownerPage, baseUrl);
  await ownerPage.getByLabel('Enviar foto: Foto de abertura').setInputFiles(photoFile(1));
  await ownerPage.getByText('Foto enviada.').first().waitFor();
  await ownerPage.getByLabel('Enviar foto: Galeria').setInputFiles(photoFile(2));
  await ownerPage.getByAltText('Galeria, foto 1').waitFor();
  await ownerPage.getByLabel('Enviar foto: Galeria').setInputFiles(photoFile(3));
  await ownerPage.getByAltText('Galeria, foto 2').waitFor();
  const firstBefore = (await ownerPage.getByAltText('Galeria, foto 1').getAttribute('src')) ?? '';
  await ownerPage.getByRole('button', { name: 'Mover Galeria, foto 1, para depois' }).click();
  await ownerPage.getByText('Ordem salva.').first().waitFor();
  await ownerPage.waitForFunction((previous) => document.querySelector('img[alt="Galeria, foto 2"]')?.getAttribute('src') === previous, firstBefore);
  check('f', 'painel: fotos enviadas, ordem da galeria trocada pelos botões', true);

  const filled = await readLandingPhotos(browser, baseUrl);
  const isMedia = (source) => /\/v1\/public\/[^/]+\/media\/[0-9a-f-]{36}$/.test(source ?? '');
  check('f', 'landing: foto de abertura e galeria da empresa aparecem; sem foto de outro cliente',
    filled.heroSources.length === 1 && isMedia(filled.heroSources[0]) && filled.galleryItems === 2 && !filled.hasForeignPhoto, JSON.stringify(filled));
  await removeAllPhotos(ownerPage, baseUrl);
}
