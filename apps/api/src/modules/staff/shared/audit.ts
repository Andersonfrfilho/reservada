// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { auditEvents } from '@/infra/database/schema';
import type { DatabaseExecutor } from '@/infra/database/connection';

export const AUDIT_ACTION = {
  STAFF_LOGIN: 'staff.login',
  STAFF_LOGIN_FAILED: 'staff.login_failed',
  STAFF_LOCKED: 'staff.locked',
  STAFF_CREATED: 'staff.created',
  STAFF_UPDATED: 'staff.updated',
  STAFF_DEACTIVATED: 'staff.deactivated',
  STAFF_PASSWORD_RESET: 'staff.password_reset',
  STAFF_AVATAR_CHANGED: 'staff.avatar_changed',
  STAFF_PASSWORD_CHANGED: 'staff.password_changed',
  STAFF_EMAIL_CHANGED: 'staff.email_changed',
  STAFF_PHONE_CHANGED: 'staff.phone_changed',
  STAFF_RECOVERED: 'staff.recovered',
  CONVERSATION_TAKEN_OVER: 'conversation.taken_over',
  CONVERSATION_RELEASED: 'conversation.released',
  BOT_REPLY_FAILED: 'bot.reply_failed',
  // The customer got the contingency text and the conversation went to the team; metadata carries the reason only.
  CONVERSATION_CONTINGENCY: 'conversation.contingency',
  // A panel reply sent again by hand (never the text).
  CONVERSATION_MESSAGE_RESENT: 'conversation.message_resent',
  // A WhatsApp template sent by the team outside the 24 h window (charged by Meta): only the template name is kept.
  CONVERSATION_TEMPLATE_SENT: 'conversation.template_sent',
  RESERVATION_CREATED: 'reservation.created',
  RESERVATION_UPDATED: 'reservation.updated',
  RESERVATION_STATUS_CHANGED: 'reservation.status_changed',
  RESERVATION_COMPANIONS_CHANGED: 'reservation.companions_changed',
  // Metadata never carries the welcome content (gender, birthday, occasion, what the guest loves).
  RESERVATION_WELCOME_CHANGED: 'reservation.welcome_changed',
  RESERVATION_RESCHEDULED_BY_GUEST: 'reservation.rescheduled_by_guest',
  // From the provider's notice: the charge status before and after, the amount and the notice id, never the payer.
  RESERVATION_PAYMENT_REVERSED: 'reservation.payment_reversed',
  // The team cancelled an open charge of the reservation: charge id, status before and after, amount.
  RESERVATION_CHARGE_CANCELLED: 'reservation.charge_cancelled',
  // A refund step by a person (proposed, approved, sent, retried, reconciled): charge id and step, plus the amount on the proposal; the reason stays in the refund itself.
  RESERVATION_REFUND_STEP: 'reservation.refund_step',
  // The guest asked to cancel a paid reservation (days before, paid and suggested amounts) and the team's answer (approved with the amount, or declined); never the reason text.
  RESERVATION_CANCELLATION_REQUESTED: 'reservation.cancellation_requested',
  RESERVATION_CANCELLATION_DECIDED: 'reservation.cancellation_decided',
  // The team let a guest book again after the yearly limit of cancellations.
  GUEST_CANCEL_BLOCK_RELEASED: 'guest_account.cancel_block_released',
  // Money taken at the front desk: charge id, method, amount and whether a receipt was attached (never the receipt itself).
  RESERVATION_DESK_PAYMENT: 'reservation.desk_payment',
  // Someone asked for a charge that was not made to be made again (a new creation job).
  RESERVATION_PAYMENT_METHOD_CHANGED: 'reservation.payment_method_changed',
  RESERVATION_CHARGE_RETRIED: 'reservation.charge_retried',
  RESERVATION_CARD_PAYMENT: 'reservation.card_payment_on_site',
  GUEST_SAVED_CARD_REMOVED: 'guest_account.saved_card_removed',
  // Someone sent an open charge to the guest again (the e-mail with the payment button).
  RESERVATION_CHARGE_RESENT: 'reservation.charge_resent',
  // The guest accepted the security deposit term; metadata carries the channel and the term version, never the text or the IP (that lives in the acceptance row).
  RESERVATION_SECURITY_DEPOSIT_ACCEPTED: 'reservation.security_deposit_accepted',
  // Someone opened the card dispute dossier of the reservation (it carries the guest's data out of the panel).
  RESERVATION_DISPUTE_EVIDENCE_OPENED: 'reservation.dispute_evidence_opened',
  // The team recorded the guest's arrival or departure (proof that the stay was used); metadata says whether the photo ID was checked, never the document.
  RESERVATION_CHECKED_IN: 'reservation.checked_in',
  RESERVATION_CHECKED_OUT: 'reservation.checked_out',
  // Metadata carries the code and the status change, never the guest's contact or message.
  VISIT_REQUEST_CREATED: 'visit_request.created',
  VISIT_REQUEST_STATUS_CHANGED: 'visit_request.status_changed',
  ORDER_STATUS_CHANGED: 'order.status_changed',
  ORDER_PREPARED: 'order.prepared',
  CUSTOMER_ANNOTATIONS_CHANGED: 'customer.annotations_changed',
  MESSAGE_RESENT: 'message.resent',
  LIST_EXPORTED: 'list.exported',
  PACKAGE_PRICE_CHANGED: 'package.price_changed',
  MENU_ITEM_PRICE_CHANGED: 'menu_item.price_changed',
  BOT_SETTINGS_CHANGED: 'bot.settings_changed',
  SITE_SETTINGS_CHANGED: 'site.settings_changed',
  SITE_TRANSLATIONS_CHANGED: 'site.translations_changed',
  CAMPAIGN_CHANGED: 'campaign.changed',
  BUSINESS_HOURS_CHANGED: 'business_hours.changed',
  COMPANY_PROFILE_CHANGED: 'company.profile_changed',
  COMPANY_THEME_CHANGED: 'company.theme_changed',
  COMPANY_RESERVATION_RULES_CHANGED: 'company.reservation_rules_changed',
  COMPANY_BOOKING_RULES_CHANGED: 'company.booking_rules_changed',
  COMPANY_HOLIDAY_CREATED: 'company.holiday_created',
  COMPANY_HOLIDAY_REMOVED: 'company.holiday_removed',
  COMPANY_HOLIDAY_SETTINGS_CHANGED: 'company.holiday_settings_changed',
  COMPANY_REVIEW_LINK_CHANGED: 'company.review_link_changed',
  COMPANY_CERTIFICATE_UPLOADED: 'company.certificate_uploaded',
  COMPANY_CERTIFICATE_REMOVED: 'company.certificate_removed',
  // NFS-e Nacional: metadata carries the environment, the auto-issue flag and the names of the fields that changed, never a document or a value.
  COMPANY_FISCAL_SETTINGS_CHANGED: 'company.fiscal_settings_changed',
  COMPANY_FISCAL_CONNECTION_TESTED: 'company.fiscal_connection_tested',
  // A person asked for a service invoice again, typed the taker's document (the document itself is never recorded) or cancelled it (reason length only).
  INVOICE_REISSUED: 'invoice.reissued',
  INVOICE_TAKER_DOCUMENT_TYPED: 'invoice.taker_document_typed',
  INVOICE_MANUAL_REQUESTED: 'invoice.manual_requested',
  INVOICE_CANCELLED: 'invoice.cancelled',
  // Metadata carries the provider, the environment and which secrets changed, never a key or token.
  PAYMENT_CONNECTION_SAVED: 'payment_connection.saved',
  PAYMENT_CONNECTION_REMOVED: 'payment_connection.removed',
  PAYMENT_CONNECTION_TESTED: 'payment_connection.tested',
  // Channel manager (Beds24): metadata carries the provider and which parts changed, never a token or secret.
  CHANNEL_CONNECTION_SAVED: 'channel_connection.saved',
  CHANNEL_CONNECTION_REMOVED: 'channel_connection.removed',
  CHANNEL_CONNECTION_TESTED: 'channel_connection.tested',
  CHANNEL_WEBHOOK_SECRET_GENERATED: 'channel_connection.webhook_secret_generated',
  CHANNEL_ROOM_LINKS_SAVED: 'channel_connection.room_links_saved',
  CHANNEL_ROOMS_CREATED: 'channel_connection.rooms_created',
  CHANNEL_PORTAL_PRICING_SAVED: 'channel_connection.portal_pricing_saved',
  CHANNEL_ROOM_CONTENT_SENT: 'channel_connection.room_content_sent',
  CHANNEL_BOOKING_APPLIED: 'channel_booking.applied',
  EVOLUTION_LINE_CREATED: 'evolution_line.created',
  FISCAL_SETTINGS_SAVED: 'fiscal_settings.saved',
  FISCAL_SETTINGS_REGISTERED: 'fiscal_settings.registered',
  SERVICE_INVOICE_REQUESTED: 'service_invoice.requested',
  SERVICE_INVOICE_CANCELLED: 'service_invoice.cancelled',
  SERVICE_INVOICE_FILE_OPENED: 'service_invoice.file_opened',
  EVOLUTION_LINE_DISCONNECTED: 'evolution_line.disconnected',
  EVOLUTION_LINE_PROFILE_CHANGED: 'evolution_line.profile_changed',
  WHATSAPP_PROFILE_CHANGED: 'whatsapp.profile_changed',
  POST_SALE_SETTINGS_CHANGED: 'post_sale.settings_changed',
  POST_SALE_MESSAGE_RESENT: 'post_sale.message_resent',
  GOOGLE_CALENDAR_CONNECTED: 'google_calendar.connected',
  GOOGLE_CALENDAR_DISCONNECTED: 'google_calendar.disconnected',
  GOOGLE_CALENDAR_KINDS_CHANGED: 'google_calendar.kinds_changed',
  GOOGLE_CALENDAR_REPROCESSED: 'google_calendar.reprocessed',
  // Guest Google Agenda (spec 011): metadata only carries ids and flags, never the token or the Google account.
  GUEST_GOOGLE_CALENDAR_CONNECTED: 'guest_google_calendar.connected',
  GUEST_GOOGLE_CALENDAR_DISCONNECTED: 'guest_google_calendar.disconnected',
  GUEST_GOOGLE_CALENDAR_REPROCESSED: 'guest_google_calendar.reprocessed',
  COMPANY_GUEST_GOOGLE_CALENDAR_CHANGED: 'company.guest_google_calendar_changed',
  WHATSAPP_DISPLAY_NAME_REQUESTED: 'whatsapp.display_name_requested',
  // The server made a new webhook token; metadata only says whether it replaced one, never the value.
  // A person asked for a stuck payment notice to be processed again; metadata carries the state before and after, never the notice's content.
  PAYMENT_WEBHOOK_EVENT_REPROCESSED: 'payment_webhook_event.reprocessed',
  PAYMENT_WEBHOOK_TOKEN_GENERATED: 'payment_connection.webhook_token_generated',
  GUEST_PASSWORD_CHANGED: 'guest_account.password_changed',
  GUEST_EMAIL_CHANGED: 'guest_account.email_changed',
  GUEST_PHONE_CHANGED: 'guest_account.phone_changed',
  GUEST_PHOTO_CHANGED: 'guest_account.photo_changed',
  GUEST_PHONE_VERIFIED: 'guest_account.phone_verified',
  // Metadata says what the team did (e-mail swapped, unlocked), never the values.
  GUEST_PHONE_VERIFICATION_DECLINED: 'guest_account.phone_verification_declined',
  GUEST_ACCOUNT_RECOVERED: 'guest_account.recovered',
  COMPANY_GUEST_ACTIVATION_CHANGED: 'company.guest_activation_changed',
  COMPANY_PHONE_VERIFICATION_CHANGED: 'company.phone_verification_changed',
  COMPANY_BIRTHDAY_SUGGESTIONS_CHANGED: 'company.birthday_suggestions_changed',
  COMPANY_SWITCHES_CHANGED: 'company.switches_changed',
  SUGGESTION_RULE_CHANGED: 'suggestion_rule.changed',
  STAY_RULE_CHANGED: 'stay_rule.changed',
  GUEST_OFFERS_CONSENT_CHANGED: 'guest_account.offers_consent_changed',
  // Metadata says only whether the billing profile was saved or removed, never the CPF or the address.
  GUEST_BILLING_PROFILE_CHANGED: 'guest_account.billing_profile_changed',
  GUEST_FISCAL_DOCUMENT_CHANGED: 'guest_account.fiscal_document_changed',
  GUEST_FISCAL_DOCUMENT_RETAINED: 'guest_account.fiscal_document_retained',
  DATA_DELETION_REQUESTED: 'data_deletion.requested',
  DATA_DELETION_COMPLETED: 'data_deletion.completed',
  DATA_DELETION_DECLINED: 'data_deletion.declined',
  // Accounts to pay: metadata keeps only the attachment id, type and size, never the file name or content.
  EXPENSE_ATTACHMENT_ADDED: 'expense_attachment.added',
  EXPENSE_ATTACHMENT_REMOVED: 'expense_attachment.removed',
  EXPENSE_ATTACHMENT_OPENED: 'expense_attachment.opened',
} as const;
export type AuditAction = (typeof AUDIT_ACTION)[keyof typeof AUDIT_ACTION];

export const AUDIT_ACTOR = { STAFF: 'staff', GUEST: 'guest', SYSTEM: 'system' } as const;

export type RecordAuditParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly actorId: string | undefined;
  readonly actorKind?: (typeof AUDIT_ACTOR)[keyof typeof AUDIT_ACTOR];
  readonly action: AuditAction;
  readonly targetKind?: string | undefined;
  readonly targetId?: string | undefined;
  readonly ip?: string | undefined;
  readonly metadata?: Record<string, unknown> | undefined;
};

export async function recordAudit(params: RecordAuditParams): Promise<void> {
  await params.executor.insert(auditEvents).values({
    tenantId: params.tenantId,
    actorKind: params.actorKind ?? AUDIT_ACTOR.STAFF,
    actorId: params.actorId ?? null,
    action: params.action,
    targetKind: params.targetKind ?? null,
    targetId: params.targetId ?? null,
    ip: params.ip ?? null,
    metadata: params.metadata ?? {},
  });
}
