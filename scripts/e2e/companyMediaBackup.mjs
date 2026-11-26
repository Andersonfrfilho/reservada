// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Os roteiros de marca e fotos apagam a mídia da empresa; guardar antes e restaurar depois deixa a instância como estava.
const BRAND_SLOT_BY_FIELD = { logoUrl: 'logo', markUrl: 'mark', lightUrl: 'light', faviconUrl: 'favicon' };
const PHOTO_KINDS = ['hero', 'gallery'];

async function ownerToken(baseUrl, owner) {
  const login = await fetch(`${baseUrl}/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(owner) });
  return (await login.json()).data.accessToken;
}

async function callApi({ baseUrl, token, method, path, file }) {
  const body = file ? new FormData() : undefined;
  if (body) body.set('file', new Blob([file.bytes], { type: file.type }), 'media');
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { authorization: `Bearer ${token}` }, body });
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}`);
  return (await response.json()).data;
}

async function download(baseUrl, url) {
  const response = await fetch(`${baseUrl}${url}`);
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return { bytes: new Uint8Array(await response.arrayBuffer()), type: response.headers.get('content-type') ?? 'application/octet-stream' };
}

export async function saveCompanyMedia(baseUrl, owner) {
  const token = await ownerToken(baseUrl, owner);
  const brandUrls = await callApi({ baseUrl, token, method: 'GET', path: '/v1/settings/brand' });
  const photoUrls = await callApi({ baseUrl, token, method: 'GET', path: '/v1/settings/photos' });
  const brand = [];
  for (const [field, slot] of Object.entries(BRAND_SLOT_BY_FIELD)) {
    if (brandUrls[field]) brand.push({ slot, file: await download(baseUrl, brandUrls[field]) });
  }
  const photos = [];
  for (const kind of PHOTO_KINDS) {
    for (const photo of photoUrls[kind]) photos.push({ kind, file: await download(baseUrl, photo.url) });
  }
  return { brand, photos };
}

export async function restoreCompanyMedia(baseUrl, owner, snapshot) {
  const token = await ownerToken(baseUrl, owner);
  const current = await callApi({ baseUrl, token, method: 'GET', path: '/v1/settings/photos' });
  for (const slot of Object.values(BRAND_SLOT_BY_FIELD)) await callApi({ baseUrl, token, method: 'DELETE', path: `/v1/settings/brand/${slot}` });
  for (const kind of PHOTO_KINDS) {
    for (const photo of current[kind]) await callApi({ baseUrl, token, method: 'DELETE', path: `/v1/settings/photos/${kind}/${photo.id}` });
  }
  for (const { slot, file } of snapshot.brand) await callApi({ baseUrl, token, method: 'POST', path: `/v1/settings/brand/${slot}`, file });
  for (const { kind, file } of snapshot.photos) await callApi({ baseUrl, token, method: 'POST', path: `/v1/settings/photos/${kind}`, file });
}
