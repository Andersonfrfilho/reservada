// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { isValidIsoDate } from '@/shared/time/dates';

import { CAMPAIGN_TERMS_MAXIMUM_LENGTH, CAMPAIGN_TEXT_MAXIMUM_LENGTH, COUPON_CODE_PATTERN } from './campaign.constant';

const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const optionalDate = z.preprocess((value) => (value === '' || value === undefined ? null : value), isoDate.nullable());
const normalizeCode = (raw: string): string => raw.trim().toUpperCase().replace(/\s+/g, '');

// The coupon campaign of a tenant pack: percent offer over inclusive local days; it goes into the coupon module on import.
export const campaignPackSchema = z.object({
  title: z.string().trim().max(120).default(''),
  text: z.string().trim().max(CAMPAIGN_TEXT_MAXIMUM_LENGTH).default(''),
  discountPercent: z.number().int('Use um número inteiro').min(1, 'O desconto vai de 1% a 100%').max(100, 'O desconto vai de 1% a 100%'),
  validFrom: optionalDate,
  validTo: optionalDate,
  couponCode: z.string().trim().max(24).transform(normalizeCode).refine((code) => code === '' || COUPON_CODE_PATTERN.test(code), 'O cupom usa 4 a 24 letras, números ou hífen'),
  isActive: z.boolean(),
  isAutomatic: z.boolean().default(false),
  terms: z.string().trim().max(CAMPAIGN_TERMS_MAXIMUM_LENGTH).default(''),
  // Packs written before the module still carry the customer tag; the module has no such field, so it is read and ignored.
  leadTag: z.string().trim().max(30).optional(),
}).refine((value) => !value.isActive || value.title.length > 0, { message: 'Informe o título da campanha', path: ['title'] })
  .refine((value) => value.validFrom === null || value.validTo === null || value.validFrom <= value.validTo, { message: 'O fim precisa ser depois do início', path: ['validTo'] });
