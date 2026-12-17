// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { FISCAL_ENVIRONMENT } from './invoices.constant';

const optionalDigits = (digits: number, label: string) => z.string().trim().regex(new RegExp(`^(\\d{${digits}})?$`, 'u'), `${label}: ${digits} dígitos, só números`);

export const fiscalSettingsInputSchema = z.object({
  isAutoIssueEnabled: z.boolean(),
  environment: z.enum([FISCAL_ENVIRONMENT.HOMOLOGATION, FISCAL_ENVIRONMENT.PRODUCTION]),
  // Moving to production needs the owner to say so on purpose; staying in production keeps the earlier confirmation.
  confirmProduction: z.boolean().optional(),
  municipalityIbgeCode: optionalDigits(7, 'Código IBGE do município'),
  simplesOption: z.enum(['1', '2', '3']),
  simplesRegime: z.enum(['1', '2', '3']),
  nationalTaxCode: optionalDigits(6, 'Código de tributação nacional'),
  nbsCode: optionalDigits(9, 'NBS'),
  municipalServiceCode: z.string().trim().max(20),
  serviceDescription: z.string().trim().max(500),
  issRate: z.number().min(0).max(100),
  isIssRetained: z.boolean(),
  dpsSeries: z.string().trim().regex(/^[1-9]\d{0,4}$/u, 'Série da DPS: 1 a 5 dígitos, sem zeros à esquerda'),
  // IBS/CBS group (layout 1.02). Codes from the company's accountant; never a default here.
  taxSituationCode: optionalDigits(3, 'CST do IBS/CBS'),
  taxClassificationCode: optionalDigits(6, 'Classificação tributária (cClassTrib)'),
  operationIndicatorCode: optionalDigits(6, 'Indicador de operação (cIndOp)'),
  finalConsumerIndicator: z.enum(['', '0', '1']).default(''),
  // Off = the DPS goes without the IBS/CBS group (`ibscbs: false`); then the four codes above are not asked for.
  isIbsCbsGroupSent: z.boolean().default(true),
  // Only to move the counter forward (a DPS number already used outside this system); a lower value is refused.
  nextDpsNumber: z.number().int().positive().max(999_999_999_999_999).optional(),
});
export type FiscalSettingsInput = z.infer<typeof fiscalSettingsInputSchema>;
