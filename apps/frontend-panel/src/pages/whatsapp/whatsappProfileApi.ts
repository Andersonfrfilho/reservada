// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from '@/api/http';

export type WhatsAppProfile = {
  readonly about: string;
  readonly description: string;
  readonly address: string;
  readonly email: string;
  readonly websites: readonly string[];
  readonly vertical: string;
  readonly profilePictureUrl: string | null;
};
export type WhatsAppDisplayName = { readonly verifiedName: string | null; readonly nameStatus: string | null; readonly newDisplayName: string | null; readonly newNameStatus: string | null };
export type WhatsAppProfileState = { readonly isAvailable: boolean; readonly profile: WhatsAppProfile | null; readonly name: WhatsAppDisplayName | null };
export type WhatsAppProfileInput = Omit<WhatsAppProfile, 'profilePictureUrl'>;

const PATH = '/whatsapp/profile';

export const whatsappProfileApi = {
  read: (): Promise<WhatsAppProfileState> => request<WhatsAppProfileState>(PATH),
  save: (input: WhatsAppProfileInput): Promise<WhatsAppProfile> => request<WhatsAppProfile>(PATH, { method: 'PUT', body: input }),
  photo: (file: File): Promise<WhatsAppProfile> => {
    const formData = new FormData();
    formData.append('file', file);
    return request<WhatsAppProfile>(`${PATH}/photo`, { method: 'PUT', formData });
  },
  requestName: (name: string): Promise<WhatsAppDisplayName> => request<WhatsAppDisplayName>(`${PATH}/display-name`, { method: 'POST', body: { name } }),
};

// Meta's categories in the team's words.
export const VERTICAL_LABEL: Readonly<Record<string, string>> = {
  HOTEL: 'Hotel e hospedagem', RESTAURANT: 'Restaurante', TRAVEL: 'Viagem e turismo', EVENT_PLAN: 'Eventos', ENTERTAIN: 'Entretenimento', RETAIL: 'Loja', GROCERY: 'Mercado',
  BEAUTY: 'Beleza', HEALTH: 'Saúde', EDU: 'Educação', PROF_SERVICES: 'Serviços profissionais', FINANCE: 'Finanças', AUTO: 'Automotivo', APPAREL: 'Roupas', NONPROFIT: 'Sem fins lucrativos', GOVT: 'Governo', OTHER: 'Outro',
};

export const NAME_STATUS_VIEW: Readonly<Record<string, { readonly label: string; readonly tone: 'green' | 'amber' | 'red' | 'gray' }>> = {
  APPROVED: { label: 'Aprovado', tone: 'green' }, AVAILABLE_WITHOUT_REVIEW: { label: 'Aprovado', tone: 'green' }, PENDING_REVIEW: { label: 'Em análise pela Meta', tone: 'amber' },
  DECLINED: { label: 'Recusado pela Meta', tone: 'red' }, EXPIRED: { label: 'Expirado', tone: 'gray' }, NONE: { label: 'Sem pedido', tone: 'gray' },
};
