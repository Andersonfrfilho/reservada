// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { AttributionsService } from './attributions.service';
import { extractAttributionCode } from './attributionCode';
import type { MetaReferral } from './marketing.types';

const logger = createLogger('marketing.whatsapp');
// Column lengths of marketing_attributions (migration 0047); fields the table does not keep get a generous cap.
const REFERRAL_FIELD_LENGTHS = {
  source_url: 500, source_id: 100, source_type: 40, headline: 200, ctwa_clid: 300,
  body: 500, media_type: 40, image_url: 500, video_url: 500, thumbnail_url: 500,
} as const;
const REFERRAL_FIELDS = Object.keys(REFERRAL_FIELD_LENGTHS) as readonly (keyof typeof REFERRAL_FIELD_LENGTHS)[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// The installed contracts strip `referral` from inbound messages; this reads it structurally so it lights up once the release that carries it is installed.
export function readReferral(message: unknown): MetaReferral | undefined {
  const raw = isRecord(message) ? message['referral'] : undefined;
  if (!isRecord(raw)) return undefined;
  const referral: Record<string, string> = {};
  for (const field of REFERRAL_FIELDS) {
    const value = raw[field];
    if (typeof value === 'string' && value !== '') referral[field] = value.slice(0, REFERRAL_FIELD_LENGTHS[field]);
  }
  return Object.keys(referral).length === 0 ? undefined : referral;
}

export type InboundAttributionParams = {
  readonly companyId: string;
  readonly whatsappNumber: string;
  readonly sessionId: string | undefined;
};

// Ties a WhatsApp conversation to where the customer came from: the code the site wrote at the end of the greeting, or Meta's click-to-WhatsApp referral.
export class WhatsAppAttributionRecorder {
  constructor(private readonly attributions: AttributionsService) {}

  // Call from `onMessageReceived` now; the day the SDK's `onReferralReceived` is installed, it calls `recordReferral` directly.
  async recordInbound(params: InboundAttributionParams & { readonly message: unknown; readonly text: string | undefined }): Promise<void> {
    try {
      const referral = readReferral(params.message);
      if (referral) await this.recordReferral({ ...params, referral });
      if (params.text) await this.recordCode({ ...params, text: params.text });
    } catch (error: unknown) {
      logger.warn('conversation attribution not recorded', { error: describeError(error) });
    }
  }

  async recordReferral(params: InboundAttributionParams & { readonly referral: MetaReferral }): Promise<void> {
    const { id } = await this.attributions.createFromReferral({ tenantId: params.companyId, referral: params.referral });
    await this.attributions.linkConversation({ tenantId: params.companyId, sessionId: params.sessionId, phone: params.whatsappNumber, attributionId: id });
  }

  private async recordCode(params: InboundAttributionParams & { readonly text: string }): Promise<void> {
    const code = extractAttributionCode(params.text);
    if (code === undefined) return;
    const attributionId = await this.attributions.findIdByCode({ tenantId: params.companyId, code });
    if (attributionId === undefined) return;
    await this.attributions.linkConversation({ tenantId: params.companyId, sessionId: params.sessionId, phone: params.whatsappNumber, attributionId });
  }
}
