// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { renderNfseNacionalDanfse, type RenderNfseNacionalDanfseInput } from '@adatechnology/fiscal-provider';
import sharp from 'sharp';

import { findBrandMedia } from '@/modules/mail/mail.routes';
import { isHexColor, relativeLuminance } from '@/modules/mail/emailBlocks';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { createLogger } from '@/shared/logging/logger';

import { INVOICE_NOTE_NOTICE } from './invoices.constant';

const logger = createLogger('invoice-danfse');
const SVG_MIME = 'image/svg+xml';
const LOGO_HEIGHT_PX = 240;
const MINIMUM_CONTRAST_ON_WHITE = 4.5;

export type DanfseBrand = Pick<RenderNfseNacionalDanfseInput, 'logo' | 'accentColor'>;
export type DanfseRendererDependencies = {
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly mediaStore: TenantMediaStore;
  readonly render?: (input: RenderNfseNacionalDanfseInput) => Promise<{ readonly bytes: Uint8Array }>;
};

// The SDK takes only PNG/JPEG; SVG and WebP are drawn to PNG, on a transparent background, at a size that stays sharp on paper.
async function toPdfLogo(params: { readonly bytes: Buffer; readonly mime: string }): Promise<Buffer> {
  return sharp(params.bytes, params.mime === SVG_MIME ? { density: 300 } : {}).resize({ height: LOGO_HEIGHT_PX, fit: 'inside', withoutEnlargement: false }).png().toBuffer();
}

// The company colour only goes on the page when it reads on white; otherwise the SDK keeps its own sober default.
export function accentColorFor(color: string | undefined): string | undefined {
  if (!isHexColor(color)) return undefined;
  return 1.05 / (relativeLuminance(color) + 0.05) >= MINIMUM_CONTRAST_ON_WHITE ? color : undefined;
}

async function loadBrand(dependencies: DanfseRendererDependencies, tenantId: string): Promise<DanfseBrand> {
  const found = await findBrandMedia({ tenantsService: dependencies.tenantsService as TenantsService, mediaStore: dependencies.mediaStore, tenantId });
  if (!found) return {};
  const accentColor = accentColorFor(found.primaryColor);
  const logo = await toPdfLogo({ bytes: Buffer.from(found.media.bytes), mime: found.media.mime }).catch((error: unknown) => {
    logger.warn('invoice pdf logo skipped', { tenantId, error: error instanceof Error ? error.name : 'unknown' });
    return null;
  });
  return { ...(logo ? { logo } : {}), ...(accentColor ? { accentColor } : {}) };
}

// The authorized XML is never touched: only the drawing around it carries the brand. A brand that cannot be read never stops the note.
export function createDanfseRenderer(dependencies: DanfseRendererDependencies): (params: { readonly tenantId: string; readonly xml: string; readonly isCancelled?: boolean }) => Promise<Uint8Array> {
  const render = dependencies.render ?? renderNfseNacionalDanfse;
  return async ({ tenantId, xml, isCancelled }) => {
    const brand = await loadBrand(dependencies, tenantId).catch((error: unknown) => {
      logger.warn('invoice pdf brand skipped', { tenantId, error: error instanceof Error ? error.name : 'unknown' });
      return {} as DanfseBrand;
    });
    // A cancelled note keeps the brand and gets the SDK's CANCELADA stamp; the XML stays the authorized one.
    return (await render({ xml, notice: INVOICE_NOTE_NOTICE, ...brand, ...(isCancelled ? { cancelled: true } : {}) })).bytes;
  };
}
