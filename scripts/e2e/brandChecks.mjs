// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Marca da empresa: o dono envia pelo painel (Site → Marca) e a imagem aparece; "Usar padrão" devolve a marca do sistema.
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SAFE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#0d4a4c" d="M0 0h10v10H0z"/></svg>';
const UNSAFE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>';

async function openBrandSection(ownerPage, baseUrl) {
  await ownerPage.goto(`${baseUrl}/painel/site`);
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
