// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Conversion events of the public site; a company can map each one to a Google Ads conversion label.
export const MARKETING_EVENT = { WHATSAPP_CLICK: 'whatsapp_click', RESERVATION_REQUEST_SENT: 'reservation_request_sent', ORDER_SENT: 'order_sent' } as const;
export type MarketingEvent = (typeof MARKETING_EVENT)[keyof typeof MARKETING_EVENT];
export const GOOGLE_ADS_CONVERSION_EVENTS = [MARKETING_EVENT.WHATSAPP_CLICK, MARKETING_EVENT.RESERVATION_REQUEST_SENT, MARKETING_EVENT.ORDER_SENT] as const;
