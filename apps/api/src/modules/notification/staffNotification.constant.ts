// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PERMISSION, type Permission } from '@/modules/staff/shared/permissions.constant';

export const STAFF_NOTICE_TEMPLATE_KEY = 'staff.notice';
export const STAFF_NOTICE_CHANNEL = 'inbox';
export const STAFF_NOTICE_PUSH_CHANNEL = 'push';

export const STAFF_NOTIFICATION_CATEGORY = {
  RESERVATION: 'reservation',
  QUOTE: 'quote',
  ORDER: 'order',
  HANDOFF: 'handoff',
  CANCELLATION: 'cancellation',
  CERTIFICATE: 'certificate',
  CONTENT: 'content',
} as const;
export type StaffNotificationCategory = (typeof STAFF_NOTIFICATION_CATEGORY)[keyof typeof STAFF_NOTIFICATION_CATEGORY];

// Who is told: whoever holds the permission that opens the item (front desk: reservations, orders, handoff; owner: also the certificate).
export const CATEGORY_PERMISSION: Readonly<Record<StaffNotificationCategory, Permission>> = {
  reservation: PERMISSION.RESERVATIONS_MANAGE,
  quote: PERMISSION.RESERVATIONS_MANAGE,
  order: PERMISSION.ORDERS_MANAGE,
  handoff: PERMISSION.CONVERSATIONS_MANAGE,
  cancellation: PERMISSION.RESERVATIONS_MANAGE,
  certificate: PERMISSION.COMPANY_MANAGE,
  content: PERMISSION.CONTENT_MANAGE,
};

export const PANEL_LINK = {
  RESERVATION: (reservationCode: string): string => `/reservas?q=${reservationCode}`,
  ORDER: (orderCode: string): string => `/pedidos?q=${orderCode}`,
  CONVERSATION: (conversationId: string): string => `/conversas/${conversationId}`,
  NEWS_PENDING_REVIEW: '/novidades?tab=pending_review&origin=community',
  NEWS_COMMUNITY: '/novidades?origin=community',
} as const;

export const HANDOFF_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
