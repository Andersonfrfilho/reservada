// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { WhatsAppModule } from './whatsappModule';

const SIGNATURE_PREFIX = 'sha256=';

// The simulator's own way into the pipeline: a module instance (or the only one, in simulator mode) whose secret is random per boot and never the Meta one.
export type SimulatorIngress = { readonly module: MetaWhatsAppModule; readonly appSecret: string };

export type SimulatorCommand = Parameters<MetaWhatsAppModule['webhook']['buildPreviewPayload']>[0];

export type DeliverSimulatorInboundParams = {
  readonly whatsapp: WhatsAppModule;
  readonly companyId: string;
  readonly command: SimulatorCommand;
  readonly profileName?: string | undefined;
};

export async function deliverSimulatorInbound(params: DeliverSimulatorInboundParams): Promise<void> {
  const { whatsapp, companyId, command, profileName } = params;
  if (!whatsapp.simulator) throw new Error('simulator is not available in this environment');
  const { module, appSecret } = whatsapp.simulator;
  const rawBody = JSON.stringify(module.webhook.buildPreviewPayload(command, profileName ? { profileName } : undefined));
  const signatureHeader = `${SIGNATURE_PREFIX}${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  await module.webhook.receive.execute({ companyId, rawBody, signatureHeader });
  await whatsapp.worker.drain();
}
