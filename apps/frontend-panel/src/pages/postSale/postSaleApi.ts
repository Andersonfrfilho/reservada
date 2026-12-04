// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from '@/api/http';
import type { ChipTone } from '@/ui/Chip';
import type { IconName } from '@/ui/Icon';

export type PostSaleMilestone = 'before_check_in' | 'welcome' | 'farewell' | 'review' | 'return_coupon';
export type MilestoneSettings = { readonly isEnabled: boolean; readonly dayOffset: number; readonly time: string };
export type PostSaleSettings = { readonly isEnabled: boolean; readonly returnCouponCode: string; readonly milestones: Readonly<Record<PostSaleMilestone, MilestoneSettings>> };
export type PostSaleMessage = { readonly id: string; readonly milestone: PostSaleMilestone; readonly status: string; readonly reason: string | null; readonly scheduledFor: string; readonly sentAt: string | null; readonly reservationCode: string; readonly guestFirstName: string };

export const MILESTONE_VIEW: Readonly<Record<PostSaleMilestone, { readonly label: string; readonly anchor: 'entrada' | 'saída'; readonly hint: string }>> = {
  before_check_in: { label: 'Lembrete antes da entrada', anchor: 'entrada', hint: 'Data, área do hóspede com como chegar e pagamentos.' },
  welcome: { label: 'Boas-vindas na chegada', anchor: 'entrada', hint: 'No dia da entrada.' },
  farewell: { label: 'Despedida', anchor: 'saída', hint: 'No dia da saída.' },
  review: { label: 'Pedido de avaliação no Google', anchor: 'saída', hint: 'Só sai com o link de avaliação em Empresa > Reservas.' },
  return_coupon: { label: 'Cupom para voltar', anchor: 'saída', hint: 'Só sai com o cupom preenchido acima.' },
};
export const MILESTONE_ORDER: readonly PostSaleMilestone[] = ['before_check_in', 'welcome', 'farewell', 'review', 'return_coupon'];

export const MESSAGE_STATUS_VIEW: Readonly<Record<string, { readonly label: string; readonly tone: ChipTone; readonly icon: IconName }>> = {
  scheduled: { label: 'Agendada', tone: 'amber', icon: 'clock' },
  sent: { label: 'Enviada', tone: 'green', icon: 'check' },
  skipped: { label: 'Não enviada', tone: 'gray', icon: 'minus' },
  failed: { label: 'Falhou', tone: 'red', icon: 'alert' },
};

export const postSaleApi = {
  settings: (): Promise<PostSaleSettings> => request<PostSaleSettings>('/post-sale/settings'),
  save: (settings: PostSaleSettings): Promise<PostSaleSettings> => request<PostSaleSettings>('/post-sale/settings', { method: 'PUT', body: settings }),
  messages: (query: { readonly page: number; readonly perPage: number; readonly status?: string | undefined }) => requestPaged<PostSaleMessage>('/post-sale/messages', query),
  resend: (messageId: string): Promise<unknown> => request(`/post-sale/messages/${messageId}/resend`, { method: 'POST' }),
};
