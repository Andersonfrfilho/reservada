// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The bot recognises a pending activation (same behaviour as the SDK user-module `createPendingVerificationInterceptor`): called before the flow on every message.
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';

import type { GuestPhoneVerificationService } from './guestPhoneVerification.service';

export const ACTIVATION_BUTTON = { YES: 'pv:yes:', NO: 'pv:no:' } as const;

export type ActivationMessenger = {
  readonly sendText: (params: { readonly companyId: string; readonly whatsappNumber: string; readonly text: string }) => Promise<void>;
  readonly sendButtons: (params: { readonly companyId: string; readonly whatsappNumber: string; readonly body: string; readonly buttons: readonly { readonly id: string; readonly title: string }[] }) => Promise<void>;
};

export type ActivationInbound = { readonly companyId: string; readonly whatsappNumber: string; readonly text?: string | undefined; readonly buttonId?: string | undefined; readonly messenger: ActivationMessenger };

export class GuestActivationBot {
  constructor(private readonly verification: GuestPhoneVerificationService, private readonly botTexts: BotTextRenderer) {}

  // true = answered here, the normal flow must not run.
  async handle(message: ActivationInbound): Promise<boolean> {
    const { companyId, whatsappNumber, messenger } = message;
    const tenantId = companyId;
    const say = async (key: 'phone_activation_confirmed' | 'phone_activation_declined' | 'phone_activation_rejected'): Promise<void> =>
      messenger.sendText({ companyId, whatsappNumber, text: await this.botTexts.renderBotText({ tenantId, key }) });
    const now = new Date();

    if (message.buttonId?.startsWith(ACTIVATION_BUTTON.YES)) {
      const isVerified = await this.verification.confirmPending({ tenantId, senderPhone: whatsappNumber, challengeId: message.buttonId.slice(ACTIVATION_BUTTON.YES.length), now });
      await say(isVerified ? 'phone_activation_confirmed' : 'phone_activation_rejected');
      return true;
    }
    if (message.buttonId?.startsWith(ACTIVATION_BUTTON.NO)) {
      const isDeclined = await this.verification.declinePending({ tenantId, senderPhone: whatsappNumber, challengeId: message.buttonId.slice(ACTIVATION_BUTTON.NO.length), now });
      await say(isDeclined ? 'phone_activation_declined' : 'phone_activation_rejected');
      return true;
    }
    if (!message.text) return false;

    const matched = await this.verification.matchInbound({ tenantId, text: message.text, senderPhone: whatsappNumber, now });
    if (matched.outcome !== 'ignored') {
      await say(matched.outcome === 'verified' ? 'phone_activation_confirmed' : 'phone_activation_rejected');
      return true;
    }
    const offer = await this.verification.offerPending({ tenantId, senderPhone: whatsappNumber, now });
    if (!offer) return false;
    const [body, yes, no] = await Promise.all([
      this.botTexts.renderBotText({ tenantId, key: 'phone_activation_prompt', variables: { maskedName: offer.maskedName, maskedEmail: offer.maskedEmail } }),
      this.botTexts.renderBotText({ tenantId, key: 'phone_activation_yes' }),
      this.botTexts.renderBotText({ tenantId, key: 'phone_activation_no' }),
    ]);
    await messenger.sendButtons({ companyId, whatsappNumber, body, buttons: [{ id: `${ACTIVATION_BUTTON.YES}${offer.challengeId}`, title: yes }, { id: `${ACTIVATION_BUTTON.NO}${offer.challengeId}`, title: no }] });
    return true;
  }
}

