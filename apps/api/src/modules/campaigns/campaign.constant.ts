// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const CAMPAIGN_TAG = 'Campanhas';
export const DEFAULT_LEAD_TAG = 'cupom-inauguracao';
export const COUPON_CODE_PATTERN = /^[A-Z0-9-]{4,24}$/;
export const GENERATED_CODE_LENGTH = 8;
// No 0/O or 1/I: the code is read aloud and typed on a phone.
export const GENERATED_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVALID_COUPON_MESSAGE = 'Cupom inválido ou fora da validade';
export const PRIVACY_REQUIRED_MESSAGE = 'É preciso aceitar o uso dos dados para receber o cupom';
export const CAMPAIGN_TEXT_MAXIMUM_LENGTH = 600;
export const CAMPAIGN_TERMS_MAXIMUM_LENGTH = 1500;
export const LEAD_SORT_COLUMNS = ['createdAt', 'name', 'email'] as const;
