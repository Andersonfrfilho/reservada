// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ConversationsApi, ConversationSummary, MessagePayload } from '@adatechnology/conversations-ui';

import { ApiError, request } from '@/api/http';

const MESSAGE_PAGE = 100;

function unsupported(feature: string): Promise<never> {
  return Promise.reject(new ApiError(501, { code: 'NOT_SUPPORTED', message: `${feature} ainda não está disponível no Reservada.` }));
}

// The API answers in the SDK shapes (ConversationSummary, MessagePayload); this adapter only maps routes.
// Media, documents and templates are left out on purpose: the Reservada only sends text in the 24 h window.
export const conversationsSdkApi: ConversationsApi = {
  fetchConversations: (params) => request<ConversationSummary[]>('/conversations', {
    query: { search: params?.search, waitingHuman: params?.waitingHuman ? 'true' : undefined },
  }),
  fetchMessages: (conversationId, params) => request<MessagePayload[]>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    query: { limit: params?.limit ?? MESSAGE_PAGE, before: params?.before },
  }),
  sendMessage: (conversationId, text) => request<MessagePayload>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST', body: { text },
  }),
  markRead: (conversationId) => request<void>(`/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'POST' }),
  getContext: (conversationId) => request<Record<string, unknown>>(`/conversations/${encodeURIComponent(conversationId)}/context`),
  takeover: async (conversationId) => {
    await request(`/conversations/${encodeURIComponent(conversationId)}/takeover`, { method: 'POST' });
  },
  release: async (conversationId) => {
    await request(`/conversations/${encodeURIComponent(conversationId)}/release`, { method: 'POST' });
  },
  getDocuments: async () => [],
  sendMedia: () => unsupported('Envio de arquivo'),
  sendTemplate: () => unsupported('Envio de modelo da Meta'),
  getDocumentUrl: () => unsupported('Documento'),
  getMediaProxyUrl: () => unsupported('Mídia'),
};

export function fetchConversationSummary(conversationId: string): Promise<ConversationSummary> {
  return request<ConversationSummary>(`/conversations/${encodeURIComponent(conversationId)}`);
}
