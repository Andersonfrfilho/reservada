// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createPreviewBridgeClient, createPreviewMediaPoster, toConversationSimulatorClient, type ConversationSimulatorClient } from '@adatechnology/conversations-ui/preview';
import { isPreviewContact } from '@adatechnology/meta-whatsapp-contracts';
import type { SimulatorTestContact, SimulatorTransportParams } from '@adatechnology/conversations-ui';

import { authorizedFetch } from '@/api/http';
import { sendSimulatorInbound } from '@/api/conversationsApi';

const TEST_AREA_PREFIX = '0559';
const RANDOM_DIGITS = 9;
const TEST_NAME = 'Cliente de teste';
const REAL_CONTACT_MESSAGE = 'O simulador só fala por contatos de teste. Use “Novo contato de teste”.';

const createdHandles = new Set<string>();
const PREVIEW_MEDIA_URL = '/v1/preview/media';

// The file goes to the API (session bearer, renewed like every other call); the API stores it and the webhook then references its id.
const uploadSimulatorMedia = createPreviewMediaPoster({ url: PREVIEW_MEDIA_URL, fetchImplementation: authorizedFetch });

// A leading 0 marks the simulator contact (no real wa_id starts with it); each new test contact opens its own conversation.
export function createTestContact(): SimulatorTestContact {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(RANDOM_DIGITS)), (value) => String(value % 10)).join('');
  const handle = `${TEST_AREA_PREFIX}${digits}`;
  createdHandles.add(handle);
  return { handle };
}

// The browser sends the intent; the API builds and signs the Meta payload (the app secret never leaves the server).
export function createSimulatorTransport({ handle }: SimulatorTransportParams): ConversationSimulatorClient {
  const client = toConversationSimulatorClient({ client: createPreviewBridgeClient({
    from: handle,
    uploadMedia: uploadSimulatorMedia,
    sendCommand: (command) => sendSimulatorInbound({ command, ...(createdHandles.has(handle) ? { profileName: TEST_NAME } : {}) }),
  }) });
  if (isPreviewContact(handle)) return client;
  const refuse = (): Promise<never> => Promise.reject(new Error(REAL_CONTACT_MESSAGE));
  return { ...client, sendText: refuse, sendReply: refuse };
}
