// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const MAIL_CHANNEL = 'email';
export const MAIL_LOCALE = 'pt-BR';

export const MAIL_TEMPLATE_KEY = {
  GUEST_PREBOOKING_RECEIVED: 'mail.guest.prebooking-received',
  GUEST_ORDER_RECEIVED: 'mail.guest.order-received',
  GUEST_RESERVATION_CONFIRMED: 'mail.guest.reservation-confirmed',
  GUEST_RESERVATION_RESCHEDULED: 'mail.guest.reservation-rescheduled',
  GUEST_RESERVATION_CANCELLED: 'mail.guest.reservation-cancelled',
  GUEST_HOLD_EXPIRED: 'mail.guest.hold-expired',
  GUEST_PAYMENT_CONFIRMING: 'mail.guest.payment-confirming',
  GUEST_PAYMENT_RECEIVED: 'mail.guest.payment-received',
  GUEST_INVOICE_ISSUED: 'mail.guest.invoice-issued',
  GUEST_PAYMENT_REFUNDED: 'mail.guest.payment-refunded',
  GUEST_BALANCE_DUE: 'mail.guest.balance-due',
  GUEST_PAYMENT_PENDING: 'mail.guest.payment-pending',
  GUEST_REMINDER: 'mail.guest.reminder',
  GUEST_REVIEW_REQUEST: 'mail.guest.review-request',
  GUEST_COMMUNITY_POST_APPROVED: 'mail.guest.community-post-approved',
  GUEST_COMMUNITY_POST_REJECTED: 'mail.guest.community-post-rejected',
  GUEST_CAMPAIGN_COUPON: 'mail.guest.campaign-coupon',
  STAFF_NEW_PREBOOKING: 'mail.staff.new-prebooking',
  STAFF_GUEST_RESCHEDULED: 'mail.staff.guest-rescheduled',
  STAFF_NEW_VISIT: 'mail.staff.new-visit',
  STAFF_DAILY_SUMMARY: 'mail.staff.daily-summary',
  STAFF_ACCESS_BLOCKED: 'mail.staff.access-blocked',
  STAFF_GUEST_ON_CALL: 'mail.staff.guest-on-call',
  STAFF_DATA_DELETION_REQUEST: 'mail.staff.data-deletion-request',
  STAFF_PASSWORD_RESET: 'mail.account.staff-password-reset',
  STAFF_EMAIL_CHANGE_CONFIRMATION: 'mail.account.staff-email-change-confirmation',
  STAFF_EMAIL_CHANGED: 'mail.account.staff-email-changed',
  GUEST_EMAIL_CONFIRMATION: 'mail.account.guest-email-confirmation',
  GUEST_PASSWORD_RESET: 'mail.account.guest-password-reset',
  GUEST_EMAIL_CHANGE_CONFIRMATION: 'mail.account.guest-email-change-confirmation',
  GUEST_EMAIL_CHANGED: 'mail.account.guest-email-changed',
  GUEST_PHONE_CHANGED: 'mail.account.guest-phone-changed',
  GUEST_PASSWORD_CHANGED: 'mail.account.guest-password-changed',
  GUEST_PHONE_VERIFICATION_DECLINED: 'mail.account.guest-phone-verification-declined',
  GUEST_GOOGLE_CALENDAR_RECONNECT: 'mail.account.guest-google-calendar-reconnect',
} as const;
export type MailTemplateKey = (typeof MAIL_TEMPLATE_KEY)[keyof typeof MAIL_TEMPLATE_KEY];

export const MAIL_CATEGORY = { GUEST: 'mail_guest', STAFF: 'mail_staff', ACCOUNT: 'mail_account' } as const;

// Variables the system fills with ready HTML (already escaped); every other variable is plain text and is escaped when rendered.
export const SYSTEM_HTML_VARIABLES = ['logoHtml', 'buttonHtml', 'footerHtml', 'summaryCardHtml', 'mealsOfferHtml', 'arrivalsTableHtml', 'departuresTableHtml'] as const;
export const LOGO_CONTENT_ID = 'logo';
export const LOGO_ATTACHMENT_VARIABLE = 'logoAttachment';
export const CALENDAR_ATTACHMENT_VARIABLE = 'calendarAttachment';
export const INVOICE_PDF_ATTACHMENT_VARIABLE = 'invoicePdfAttachment';
export const INVOICE_XML_ATTACHMENT_VARIABLE = 'invoiceXmlAttachment';

// The password setup links of a confirmed reservation (one per channel, so the WhatsApp link does not cancel the e-mail one); both are consumed like a reset link.
export const AUTH_TOKEN_KIND = { GUEST_EMAIL_CONFIRMATION: 'guest_email_confirmation', GUEST_PASSWORD_RESET: 'guest_password_reset', GUEST_PASSWORD_SETUP: 'guest_password_setup', GUEST_PASSWORD_SETUP_WHATSAPP: 'guest_password_setup_wa' } as const;
export const PASSWORD_LINK_KINDS: readonly AuthTokenKind[] = [AUTH_TOKEN_KIND.GUEST_PASSWORD_RESET, AUTH_TOKEN_KIND.GUEST_PASSWORD_SETUP, AUTH_TOKEN_KIND.GUEST_PASSWORD_SETUP_WHATSAPP];
export type AuthTokenKind = (typeof AUTH_TOKEN_KIND)[keyof typeof AUTH_TOKEN_KIND];

export const EMAIL_CONFIRMATION_TTL_SECONDS = 24 * 60 * 60;
export const PASSWORD_RESET_TTL_SECONDS = 60 * 60;
// The link to create the password sent with the reservation confirmation: single use, 72 hours; after that the guest asks for a new one on the login screen.
export const PASSWORD_SETUP_TTL_SECONDS = 72 * 60 * 60;
export const REMINDER_DAYS_BEFORE = 2;
export const REVIEW_DAYS_AFTER_CHECKOUT = 1;
export const DAILY_SUMMARY_HOUR = 7;
export const MAIL_ASSET_TTL_SECONDS = 24 * 60 * 60;

// Outside production every e-mail is marked: same wording and colours as the panel's EnvironmentBanner.
export const ENVIRONMENT_SUBJECT_PREFIX = '[Teste] ';
export const ENVIRONMENT_BANNER_TEXT = '🚧 Ambiente de homologação — dados de teste';
export const ENVIRONMENT_BANNER_STYLE = { background: '#fff1c2', color: '#5c3d00', border: '#e6c866' } as const;
export const ENVIRONMENT_TAG = 'env';
export const ENVIRONMENT_HEADER = 'X-Environment';
