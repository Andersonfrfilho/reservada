// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const CAMPAIGN_TAG = 'Campanhas';
export const DEFAULT_LEAD_TAG = 'cupom-inauguracao';
export const COUPON_CODE_PATTERN = /^[A-Z0-9-]{4,24}$/;
export const INVALID_COUPON_MESSAGE = 'Cupom inválido ou fora da validade';
export const PRIVACY_REQUIRED_MESSAGE = 'É preciso aceitar o uso dos dados para receber o cupom';
export const CAMPAIGN_UNAVAILABLE_MESSAGE = 'Esta campanha não está disponível';
export const CAMPAIGN_TEXT_MAXIMUM_LENGTH = 600;
export const CAMPAIGN_TERMS_MAXIMUM_LENGTH = 1500;
export const DEFAULT_CAMPAIGN_NAME = 'Campanha de cupom';
export const LEAD_CONSENT_TEXT = 'Aceito o uso dos meus dados para receber o cupom e novidades da empresa, conforme a política de privacidade.';
export const COUPONS_BASE_PATH = '/v1/coupons';
export const COUPONS_ADMIN_SCOPE = 'coupons:admin';
// Nobody holds it: redeeming over HTTP is for a backend caller, and the reservation service uses the module directly.
// Front desk (customers:read): list campaigns and their contacts, nothing else.
export const COUPONS_LEADS_READ_SCOPE = 'coupons:leads:read';
export const COUPONS_SERVICE_SCOPE = 'coupons:service';
// A reservation price is only known after the package rules ran, so the coupon check uses a price no minimum subtotal would refuse.
export const COUPON_PROBE_ITEM = { productId: 'booking', priceCents: 100_000_000, quantity: 1 } as const;
// The coupon module's opaque order reference for a reservation or quote request.
export const BOOKING_ORDER_KIND = 'reservation';
export const COUPON_ALREADY_USED_BY_PERSON_MESSAGE = 'Este desconto já foi usado por você em outra reserva.';
// The automatic offer of a booking is redeemed under its own order, so a typed coupon can live on the same reservation.
export const OFFER_ORDER_KIND = 'reservation_offer';
export const OFFER_FALLBACK_NAME = 'Oferta';
