// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import { renderNfseNacionalDanfse, type RenderNfseNacionalDanfseInput } from '@adatechnology/fiscal-provider';
import sharp from 'sharp';

import { accentColorFor, createDanfseRenderer, type DanfseRendererDependencies } from '@/modules/invoices/invoiceDanfse';
import { INVOICE_NOTE_NOTICE } from '@/modules/invoices/invoices.constant';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';

const XML = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${'35'.repeat(25)}"><nNFSe>42</nNFSe><emit><CNPJ>11222333000181</CNPJ><xNome>Empresa Exemplo</xNome></emit><valores><vLiq>100.00</vLiq></valores><DPS><infDPS><dhEmi>2026-12-01T10:00:00-03:00</dhEmi><toma><CPF>12345678909</CPF><xNome>Fulano</xNome></toma><serv><cServ><xDescServ>Hospedagem</xDescServ></cServ></serv><valores><vServPrest><vServ>100.00</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`;
const TENANT_ID = 'tenant-1';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#c0392b"/><circle cx="40" cy="40" r="30" fill="#f1c40f"/></svg>';

const imageObjectsIn = (pdf: Uint8Array): number => Buffer.from(pdf).toString('latin1').split('/Subtype /Image').length - 1;

async function makePng(): Promise<Buffer> {
  const noise = Buffer.alloc(120 * 120 * 3);
  for (let index = 0; index < noise.length; index += 1) noise[index] = (index * 37 + (index >> 3) * 11) % 251;
  return sharp(noise, { raw: { width: 120, height: 120, channels: 3 } }).png().toBuffer();
}

function dependenciesOf(params: { readonly brand?: Record<string, string>; readonly theme?: string; readonly media?: Record<string, { bytes: Buffer; mime: string }>; readonly render?: DanfseRendererDependencies['render'] }): DanfseRendererDependencies {
  return {
    tenantsService: { findById: async () => ({ id: TENANT_ID, siteSettings: { brand: params.brand ?? {}, ...(params.theme ? { theme: { primaryColor: params.theme } } : {}) } }) as never },
    mediaStore: { find: async ({ mediaId }: { mediaId: string }) => params.media?.[mediaId] } as unknown as TenantMediaStore,
    ...(params.render ? { render: params.render } : {}),
  };
}

function capture(): { readonly inputs: RenderNfseNacionalDanfseInput[]; readonly render: NonNullable<DanfseRendererDependencies['render']> } {
  const inputs: RenderNfseNacionalDanfseInput[] = [];
  return { inputs, render: async (input) => { inputs.push(input); return renderNfseNacionalDanfse(input); } };
}

describe('DANFSe with the company brand', () => {
  test('puts the symbol (PNG) and the readable colour on the page, in the order mark, light, logo', async () => {
    const png = await makePng();
    const { inputs, render } = capture();
    const renderer = createDanfseRenderer(dependenciesOf({ brand: { markId: 'm', logoId: 'l' }, theme: '#2f5d4a', media: { m: { bytes: png, mime: 'image/png' }, l: { bytes: Buffer.from(SVG), mime: 'image/svg+xml' } }, render }));
    const withBrand = await renderer({ tenantId: TENANT_ID, xml: XML });
    const bare = await createDanfseRenderer(dependenciesOf({}))({ tenantId: TENANT_ID, xml: XML });
    expect(inputs[0]?.logo).toBeInstanceOf(Buffer);
    expect((await sharp(inputs[0]?.logo as Buffer).metadata()).format).toBe('png');
    expect(inputs[0]?.accentColor).toBe('#2f5d4a');
    expect(inputs[0]?.notice).toBe(INVOICE_NOTE_NOTICE);
    expect(inputs[0]?.xml).toBe(XML);
    expect(withBrand.length).toBeGreaterThan(bare.length);
    expect(imageObjectsIn(withBrand)).toBeGreaterThan(imageObjectsIn(bare));
  });

  test('converts an SVG logo to PNG', async () => {
    const { inputs, render } = capture();
    await createDanfseRenderer(dependenciesOf({ brand: { logoId: 'l' }, media: { l: { bytes: Buffer.from(SVG), mime: 'image/svg+xml' } }, render }))({ tenantId: TENANT_ID, xml: XML });
    expect((await sharp(inputs[0]?.logo as Buffer).metadata()).format).toBe('png');
  });

  test('without a brand there is no logo and no colour, and the PDF still comes out', async () => {
    const { inputs, render } = capture();
    const bytes = await createDanfseRenderer(dependenciesOf({ render }))({ tenantId: TENANT_ID, xml: XML });
    expect(inputs[0]?.logo).toBeUndefined();
    expect(inputs[0]?.accentColor).toBeUndefined();
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe('%PDF');
  });

  test('a colour that does not read on white is left to the default', () => {
    expect(accentColorFor('#ffe9a0')).toBeUndefined();
    expect(accentColorFor('not-a-colour')).toBeUndefined();
    expect(accentColorFor(undefined)).toBeUndefined();
    expect(accentColorFor('#1f3a5f')).toBe('#1f3a5f');
  });

  test('a corrupt logo never stops the note', async () => {
    const { inputs, render } = capture();
    const bytes = await createDanfseRenderer(dependenciesOf({ brand: { markId: 'm' }, theme: '#2f5d4a', media: { m: { bytes: Buffer.from('not an image'), mime: 'image/png' } }, render }))({ tenantId: TENANT_ID, xml: XML });
    expect(inputs[0]?.logo).toBeUndefined();
    expect(inputs[0]?.accentColor).toBe('#2f5d4a');
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe('%PDF');
  });

  test('a failing brand lookup never stops the note', async () => {
    const { inputs, render } = capture();
    const dependencies = { ...dependenciesOf({ render }), tenantsService: { findById: async () => { throw new Error('db down'); } } };
    const bytes = await createDanfseRenderer(dependencies)({ tenantId: TENANT_ID, xml: XML });
    expect(inputs[0]?.logo).toBeUndefined();
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe('%PDF');
  });

  test('a cancelled note is drawn with the CANCELADA stamp and keeps the company brand', async () => {
    const png = await makePng();
    const { inputs, render } = capture();
    const renderer = createDanfseRenderer(dependenciesOf({ brand: { markId: 'm' }, theme: '#2f5d4a', media: { m: { bytes: png, mime: 'image/png' } }, render }));
    const authorized = await renderer({ tenantId: TENANT_ID, xml: XML });
    const cancelled = await renderer({ tenantId: TENANT_ID, xml: XML, isCancelled: true });
    expect(inputs[0]?.cancelled).toBeUndefined();
    expect(inputs[1]?.cancelled).toBe(true);
    expect(inputs[1]?.accentColor).toBe('#2f5d4a');
    expect(imageObjectsIn(cancelled)).toBe(imageObjectsIn(authorized));
    expect(Buffer.from(cancelled).equals(Buffer.from(authorized))).toBe(false);
  });
});
