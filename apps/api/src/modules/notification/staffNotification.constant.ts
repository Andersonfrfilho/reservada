// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PERMISSION, type Permission } from '@/modules/staff/shared/permissions.constant';

export const STAFF_NOTICE_TEMPLATE_KEY = 'staff.notice';
export const STAFF_NOTICE_CHANNEL = 'inbox';
export const STAFF_NOTICE_PUSH_CHANNEL = 'push';
// The guest's phone or browser (guest area "Avisar no navegador"): push only, no inbox.
export const GUEST_NOTICE_TEMPLATE_KEY = 'guest.notice';

export const STAFF_NOTIFICATION_CATEGORY = {
  RESERVATION: 'reservation',
  QUOTE: 'quote',
  VISIT: 'visit',
  ORDER: 'order',
  HANDOFF: 'handoff',
  ON_CALL: 'on_call',
  CANCELLATION: 'cancellation',
  CERTIFICATE: 'certificate',
  CONTENT: 'content',
  PRIVACY: 'privacy',
  DELIVERY: 'delivery',
  CONTINGENCY: 'contingency',
  RESERVATION_JOB: 'reservation_job',
  FINANCE: 'finance',
} as const;
export type StaffNotificationCategory = (typeof STAFF_NOTIFICATION_CATEGORY)[keyof typeof STAFF_NOTIFICATION_CATEGORY];

// Who is told: whoever holds the permission that opens the item (front desk: reservations, orders, handoff; owner: also the certificate).
export const CATEGORY_PERMISSION: Readonly<Record<StaffNotificationCategory, Permission>> = {
  reservation: PERMISSION.RESERVATIONS_MANAGE,
  quote: PERMISSION.RESERVATIONS_MANAGE,
  visit: PERMISSION.RESERVATIONS_MANAGE,
  order: PERMISSION.ORDERS_MANAGE,
  handoff: PERMISSION.CONVERSATIONS_MANAGE,
  on_call: PERMISSION.CONVERSATIONS_MANAGE,
  cancellation: PERMISSION.RESERVATIONS_MANAGE,
  certificate: PERMISSION.COMPANY_MANAGE,
  content: PERMISSION.CONTENT_MANAGE,
  privacy: PERMISSION.CUSTOMERS_WRITE,
  delivery: PERMISSION.BOT_MANAGE,
  contingency: PERMISSION.CONVERSATIONS_MANAGE,
  reservation_job: PERMISSION.RESERVATIONS_MANAGE,
  finance: PERMISSION.COMPANY_MANAGE,
};

export const PANEL_LINK = {
  RESERVATION: (reservationCode: string): string => `/reservas?q=${reservationCode}`,
  VISIT: (visitCode: string): string => `/visitas?q=${visitCode}`,
  ORDER: (orderCode: string): string => `/pedidos?q=${orderCode}`,
  CONVERSATION: (conversationId: string): string => `/conversas/${conversationId}`,
  NEWS_PENDING_REVIEW: '/novidades?tab=pending_review&origin=community',
  NEWS_COMMUNITY: '/novidades?origin=community',
  DATA_DELETION: '/privacidade',
  CUSTOMERS: '/clientes',
  DELIVERY_HISTORY: '/notificacoes',
  RESERVATIONS: '/reservas',
  CHANNELS: '/empresa#portais',
  PROFILE: '/perfil',
} as const;

export const HANDOFF_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
