// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { createWhatsAppProvider, type WhatsAppProvider } from '@adatechnology/meta-whatsapp-provider';

import type { OutgoingMessage } from '@/modules/bot/engine/engine.types';

export type SendParams = {
  readonly to: string;
  readonly message: OutgoingMessage;
};

export type MessageSender = {
  readonly isSimulator: boolean;
  readonly send: (params: SendParams) => Promise<{ waMessageId: string | null }>;
};

export class RecordingMessageSender implements MessageSender {
  readonly isSimulator = true;

  async send(): Promise<{ waMessageId: string | null }> {
    return { waMessageId: `sim-${randomUUID()}` };
  }
}

export type MetaSenderConfig = {
  readonly accessToken: string;
  readonly phoneNumberId: string;
  readonly apiVersion: string;
};

export class MetaCloudMessageSender implements MessageSender {
  readonly isSimulator = false;
  private readonly provider: WhatsAppProvider;

  constructor(config: MetaSenderConfig) {
    this.provider = createWhatsAppProvider({
      accessToken: config.accessToken,
      phoneNumberId: config.phoneNumberId,
      apiVersion: config.apiVersion,
    });
  }

  async send(params: SendParams): Promise<{ waMessageId: string | null }> {
    const { message, to } = params;
    switch (message.kind) {
      case 'text':
        return this.provider.messages.sendText(to, message.body);
      case 'buttons':
        return this.provider.messages.sendInteractiveButtons({
          to, bodyText: message.body, buttons: message.options.map((option) => ({ id: option.id, title: option.title })),
        });
      case 'list':
        return this.provider.messages.sendInteractiveList({
          to,
          bodyText: message.body,
          buttonText: message.buttonText,
          sections: [{
            title: 'Opções',
            rows: message.options.map((option) => (option.description
              ? { id: option.id, title: option.title, description: option.description }
              : { id: option.id, title: option.title })),
          }],
        });
    }
  }
}
