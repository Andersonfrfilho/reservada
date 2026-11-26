// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowActionHandler } from '@adatechnology/meta-whatsapp-contracts';
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('whatsapp.welcomeSticker');
const START_STATE = 'start';
const STICKER_MIME = 'image/webp';

// Host-side twin of the SDK's `createSendStickerAction`; once the SDK release is installed this body is replaced by it.
export function createWelcomeStickerAction(params: {
  readonly module: MetaWhatsAppModule;
  readonly welcomeSticker: WelcomeStickerService;
}): FlowActionHandler {
  return async ({ node, session, channel }) => {
    try {
      const sticker = await params.welcomeSticker.resolveToSend({ tenantId: session.companyId, phone: session.whatsappNumber });
      if (!sticker) return;
      const { externalMessageId } = await channel.sendMedia({
        to: session.whatsappNumber, mimeType: STICKER_MIME, filename: 'sticker.webp', buffer: sticker.bytes, asSticker: true,
      });
      await params.module.conversations.log.execute({
        companyId: session.companyId, whatsappNumber: session.whatsappNumber, direction: 'outbound', sender: 'bot', agentUserId: null,
        type: 'sticker', content: '', payload: { mimeType: STICKER_MIME, filename: 'sticker.webp', mediaUrl: sticker.publicUrl },
        waMessageId: externalMessageId, status: 'sent', startState: START_STATE,
      });
    } catch (error) {
      // A decorative message never stops the welcome that follows it.
      logger.error('welcome sticker not sent', { nodeId: node.id, tenantId: session.companyId, error: describeError(error) });
    }
  };
}
