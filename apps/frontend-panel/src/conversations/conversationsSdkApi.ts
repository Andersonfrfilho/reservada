// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanyDocument, ConversationDocument, ConversationsApi, ConversationSummary, ConversationTemplate, MessagePayload } from '@adatechnology/conversations-ui';

import { ApiError, request, requestPaged } from '@/api/http';

import { quickRepliesApi } from './quickRepliesApi';

const MESSAGE_PAGE = 100;

function unsupported(feature: string): Promise<never> {
  return Promise.reject(new ApiError(501, { code: 'NOT_SUPPORTED', message: `${feature} ainda não está disponível no Reservada.` }));
}

// The API answers in the SDK shapes (ConversationSummary, MessagePayload); this adapter only maps routes.
// Files are read-only (inbound media and the simulator's uploads); templates stay out: the Reservada only sends text in the 24 h window.
export const conversationsSdkApi: ConversationsApi = {
  ...quickRepliesApi,
  fetchConversations: (params) => request<ConversationSummary[]>('/conversations', {
    query: { search: params?.search, waitingHuman: params?.waitingHuman ? 'true' : undefined },
  }),
  fetchMessages: (conversationId, params) => request<MessagePayload[]>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    query: { limit: params?.limit ?? MESSAGE_PAGE, before: params?.before, beforeId: params?.beforeId },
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
  getDocuments: async (conversationId, params) => {
    const page = await requestPaged<ConversationDocument>('/whatsapp/documents', {
      conversationId, search: params?.search, page: params?.page, limit: params?.limit, source: params?.source, fileCategory: params?.fileCategory,
      sortDirection: params?.sortDirection, from: params?.startDate, to: params?.endDate,
    });
    return { documents: page.data, total: page.pagination.total };
  },
  getAllDocuments: async (params) => {
    const page = await requestPaged<CompanyDocument>('/whatsapp/documents', {
      search: params?.search, page: params?.page, limit: params?.limit, source: params?.source, fileCategory: params?.fileCategory, sortDirection: params?.sortDirection,
      from: String(params?.extra?.['from'] ?? params?.startDate ?? '') || undefined, to: String(params?.extra?.['to'] ?? params?.endDate ?? '') || undefined,
    });
    return { documents: page.data, total: page.pagination.total };
  },
  getDocumentUrl: async (uploadId, disposition) => (await request<{ url: string }>('/whatsapp/documents/url', { query: { uploadId, disposition: disposition ?? 'inline' } })).url,
  sendMedia: () => unsupported('Envio de arquivo'),
  // Window closed: the approved templates that fit the conversation (its latest reservation), text already filled; sending needs one chosen.
  listTemplates: (conversationId?: string) => (conversationId
    ? request<ConversationTemplate[]>(`/conversations/${encodeURIComponent(conversationId)}/templates`) : Promise.resolve([])),
  sendTemplate: async (conversationId, data) => {
    if (!data.templateName) throw new ApiError(400, { code: 'TEMPLATE_REQUIRED', message: 'Escolha um modelo aprovado para enviar.' });
    await request(`/conversations/${encodeURIComponent(conversationId)}/template`, { method: 'POST', body: { templateName: data.templateName } });
  },
  getMediaProxyUrl: () => unsupported('Mídia'),
};

// Deleting a file is for owner and manager (bot:manage); everyone with conversations:manage reads. Without the capability the screen draws no delete button.
export function conversationsApiFor(params: { readonly canDeleteDocuments: boolean }): ConversationsApi {
  if (!params.canDeleteDocuments) return conversationsSdkApi;
  return { ...conversationsSdkApi, deleteDocument: async (uploadId) => { await request<void>(`/whatsapp/documents/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }); } };
}
