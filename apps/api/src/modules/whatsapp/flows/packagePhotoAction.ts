// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowActionHandler } from '@adatechnology/meta-whatsapp-contracts';
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';
import sharp from 'sharp';

import { ProductImagesStore, detectImageMime, PRODUCT_IMAGE_PATH } from '@/modules/catalog/productImages';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { Database } from '@/infra/database/connection';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CONTEXT_KEY } from './botFlows.constant';
import { readText } from './flowContext';

const logger = createLogger('whatsapp.packagePhoto');
const START_STATE = 'start';
const TENANT_MEDIA_URL = /\/media\/([0-9a-f-]{36})$/;

type PhotoFile = { readonly bytes: Buffer; readonly mimeType: 'image/jpeg' | 'image/png' };

// WhatsApp images are JPEG or PNG: a WebP cover is sent as JPEG.
async function toWhatsAppImage(bytes: Buffer): Promise<PhotoFile | undefined> {
  const mime = detectImageMime(bytes);
  if (mime === 'image/jpeg' || mime === 'image/png') return { bytes, mimeType: mime };
  if (mime === 'image/webp') return { bytes: await sharp(bytes).jpeg({ quality: 85 }).toBuffer(), mimeType: 'image/jpeg' };
  return undefined;
}

async function loadCover(params: { readonly url: string; readonly tenantId: string; readonly database: Database; readonly mediaStore: TenantMediaStore }): Promise<PhotoFile | undefined> {
  const mediaId = params.url.match(TENANT_MEDIA_URL)?.[1];
  const stored = mediaId
    ? await params.mediaStore.find({ tenantId: params.tenantId, mediaId })
    : params.url.startsWith(`${PRODUCT_IMAGE_PATH}/`) ? await new ProductImagesStore(params.database).find(params.url.slice(PRODUCT_IMAGE_PATH.length + 1)) : undefined;
  return stored ? toWhatsAppImage(stored.bytes) : undefined;
}

// Before the package card: the cover photo with the package name as caption. A package without a photo (or one that cannot be read or sent) just goes on with the text.
export function createPackagePhotoAction(params: {
  readonly module: MetaWhatsAppModule; readonly database: Database; readonly mediaStore: TenantMediaStore; readonly packagesService: Pick<PackagesService, 'findById'>;
}): FlowActionHandler {
  return async ({ node, session, channel, context }) => {
    try {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      if (!packageId) return;
      const item = await params.packagesService.findById({ tenantId: session.companyId, packageId });
      if (!item.photoUrl) return;
      const photo = await loadCover({ url: item.photoUrl, tenantId: session.companyId, database: params.database, mediaStore: params.mediaStore });
      if (!photo) return;
      const filename = photo.mimeType === 'image/png' ? 'package.png' : 'package.jpg';
      const { externalMessageId } = await channel.sendMedia({ to: session.whatsappNumber, mimeType: photo.mimeType, filename, buffer: photo.bytes, caption: item.name });
      await params.module.conversations.log.execute({
        companyId: session.companyId, whatsappNumber: session.whatsappNumber, direction: 'outbound', sender: 'bot', agentUserId: null,
        type: 'image', content: item.name, payload: { mimeType: photo.mimeType, filename, mediaUrl: item.photoUrl },
        waMessageId: externalMessageId, status: 'sent', startState: START_STATE,
      });
    } catch (error) {
      logger.error('package photo not sent', { nodeId: node.id, tenantId: session.companyId, error: describeError(error) });
    }
  };
}
