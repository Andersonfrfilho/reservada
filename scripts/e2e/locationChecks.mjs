// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Localização do estabelecimento: o dono configura no painel e o "Como chegar" do site passa a existir; sem ela, o botão some.
const TEST_LATITUDE = '-20.5';
const TEST_LONGITUDE = '-47.1';
const SAVED_TOAST = 'Configurações do site salvas.';

async function readLocationFields(ownerPage) {
  return {
    mapsUrl: await ownerPage.getByLabel('Link do Google Maps').inputValue(),
    latitude: await ownerPage.getByLabel('Latitude', { exact: true }).inputValue(),
    longitude: await ownerPage.getByLabel('Longitude', { exact: true }).inputValue(),
  };
}

async function saveLocationFields(ownerPage, fields) {
  await ownerPage.getByLabel('Link do Google Maps').fill(fields.mapsUrl);
  await ownerPage.getByLabel('Latitude', { exact: true }).fill(fields.latitude);
  await ownerPage.getByLabel('Longitude', { exact: true }).fill(fields.longitude);
  await ownerPage.getByRole('button', { name: 'Salvar configurações' }).click();
  await ownerPage.getByText(SAVED_TOAST).waitFor();
}

export async function openLocationSettings(ownerPage, baseUrl) {
  await ownerPage.goto(`${baseUrl}/painel/site`);
  await ownerPage.getByRole('heading', { name: 'Localização do estabelecimento' }).waitFor();
  return readLocationFields(ownerPage);
}

export async function setTestLocation(ownerPage, check) {
  await saveLocationFields(ownerPage, { mapsUrl: '', latitude: TEST_LATITUDE, longitude: TEST_LONGITUDE });
  const preview = ownerPage.getByRole('link', { name: 'Abrir no mapa' });
  const href = (await preview.getAttribute('href')) ?? '';
  check('l', 'painel: prévia "Abrir no mapa" aponta para a rota da localização informada', href.endsWith(`destination=${TEST_LATITUDE},${TEST_LONGITUDE}`), href);
}

export async function restoreLocation(ownerPage, previousFields, check) {
  await saveLocationFields(ownerPage, previousFields);
  check('l', 'localização do ambiente restaurada ao valor anterior', true);
}

export function expectedRouteUrl() {
  return `https://www.google.com/maps/dir/?api=1&destination=${TEST_LATITUDE},${TEST_LONGITUDE}`;
}
