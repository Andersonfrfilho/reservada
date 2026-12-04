// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { EvolutionWhatsAppChannel } from '@adatechnology/evolution-whatsapp-provider';

export type EvolutionLineState = 'open' | 'connecting' | 'close';
export type EvolutionInstance = { readonly instanceName: string; readonly token: string };

// The only door to the Evolution server: the global key creates instances; each instance's own token does the rest. No key reaches a URL or a log.
export type EvolutionGateway = {
  readonly createInstance: (instanceName: string) => Promise<string>;
  readonly stateOf: (instance: EvolutionInstance) => Promise<EvolutionLineState>;
  readonly qrCodeOf: (instance: EvolutionInstance) => Promise<{ readonly qrBase64: string | null; readonly pairingCode: string | null }>;
  readonly ownerNumberOf: (instance: EvolutionInstance) => Promise<string | null>;
  readonly logout: (instance: EvolutionInstance) => Promise<void>;
  // The line's own WhatsApp profile (only while connected): name and photo change at once, no review.
  readonly sendText: (params: { readonly instance: EvolutionInstance; readonly to: string; readonly text: string }) => Promise<void>;
  readonly updateProfileName: (params: { readonly instance: EvolutionInstance; readonly name: string }) => Promise<void>;
  readonly updateProfilePicture: (params: { readonly instance: EvolutionInstance; readonly base64: string }) => Promise<void>;
};

const TIMEOUT_MILLISECONDS = 15_000;
const MINIMUM_NUMBER_DIGITS = 10;

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

// The token's place changes between Evolution versions (`hash` text, `hash.apikey`, `token`).
export function readInstanceToken(value: unknown): string | undefined {
  const record = recordOf(value);
  const candidates = [record['hash'], recordOf(record['hash'])['apikey'], record['token'], record['apikey'], recordOf(record['instance'])['token']];
  const found = candidates.find((item) => typeof item === 'string' && item !== '');
  return typeof found === 'string' ? found : undefined;
}

// `ownerJid` ("5534…@s.whatsapp.net") of the instance, digits only.
export function readOwnerNumber(value: unknown): string | null {
  const list = Array.isArray(value) ? value as unknown[] : [value];
  for (const item of list) {
    const record = recordOf(item);
    const instance = recordOf(record['instance']);
    for (const candidate of [record['ownerJid'], record['owner'], instance['owner'], instance['ownerJid']]) {
      if (typeof candidate !== 'string') continue;
      const digits = candidate.split('@')[0]?.replace(/\D/g, '') ?? '';
      if (digits.length >= MINIMUM_NUMBER_DIGITS) return digits;
    }
  }
  return null;
}

export function createEvolutionGateway(params: { readonly baseUrl: string; readonly globalApiKey: string; readonly fetch?: typeof fetch }): EvolutionGateway {
  const baseUrl = params.baseUrl.replace(/\/+$/, '');
  const doFetch = params.fetch ?? fetch;
  const call = async (request: { readonly method: 'GET' | 'POST' | 'DELETE'; readonly path: string; readonly apiKey: string; readonly body?: unknown }) => {
    const response = await doFetch(`${baseUrl}${request.path}`, {
      method: request.method, headers: { apikey: request.apiKey, 'content-type': 'application/json' },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }), signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
    });
    return { status: response.status, json: await response.json().catch(() => null) as unknown };
  };
  const channelOf = (instance: EvolutionInstance) => new EvolutionWhatsAppChannel({ baseUrl, instance: instance.instanceName, apiKey: instance.token, ...(params.fetch ? { fetch: params.fetch } : {}) });
  return {
    async createInstance(instanceName) {
      const created = await call({ method: 'POST', path: '/instance/create', apiKey: params.globalApiKey, body: { instanceName, integration: 'WHATSAPP-BAILEYS', qrcode: false } });
      const token = created.status < 300 ? readInstanceToken(created.json) : undefined;
      if (token) return token;
      // 403/409: the name already exists (a line removed from the database); reuse its token.
      if (created.status === 403 || created.status === 409) {
        const found = await call({ method: 'GET', path: `/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`, apiKey: params.globalApiKey });
        const existing = (Array.isArray(found.json) ? found.json as unknown[] : []).map(readInstanceToken).find((item) => item !== undefined);
        if (existing) return existing;
      }
      throw new Error(`evolution instance create failed (${created.status})`);
    },
    stateOf: (instance) => channelOf(instance).getConnectionState(),
    async qrCodeOf(instance) {
      const qr = await channelOf(instance).getQrCode();
      return { qrBase64: qr.base64, pairingCode: qr.pairingCode };
    },
    async ownerNumberOf(instance) {
      const found = await call({ method: 'GET', path: `/instance/fetchInstances?instanceName=${encodeURIComponent(instance.instanceName)}`, apiKey: instance.token });
      return found.status < 300 ? readOwnerNumber(found.json) : null;
    },
    async sendText({ instance, to, text }) {
      await channelOf(instance).sendText(to, text);
    },
    async updateProfileName({ instance, name }) {
      const result = await call({ method: 'POST', path: `/chat/updateProfileName/${encodeURIComponent(instance.instanceName)}`, apiKey: instance.token, body: { name } });
      if (result.status >= 300) throw new Error(`evolution profile name failed (${result.status})`);
    },
    async updateProfilePicture({ instance, base64 }) {
      const result = await call({ method: 'POST', path: `/chat/updateProfilePicture/${encodeURIComponent(instance.instanceName)}`, apiKey: instance.token, body: { picture: base64 } });
      if (result.status >= 300) throw new Error(`evolution profile picture failed (${result.status})`);
    },
    async logout(instance) {
      const result = await call({ method: 'DELETE', path: `/instance/logout/${encodeURIComponent(instance.instanceName)}`, apiKey: instance.token });
      // 400/404: already disconnected, which is the state asked for.
      if (result.status >= 500) throw new Error(`evolution logout failed (${result.status})`);
    },
  };
}
