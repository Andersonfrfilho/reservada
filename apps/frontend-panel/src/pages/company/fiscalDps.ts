// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type DpsNumberCheck = { readonly nextDpsNumber: number | undefined; readonly error: string | undefined };

// The counter only goes up: send it only when the owner changed it, and block a value below the one already reserved.
export function checkDpsNumber(params: { readonly raw: string; readonly upcoming: number }): DpsNumberCheck {
  const digits = params.raw.trim();
  if (digits === '' || digits === String(params.upcoming)) return { nextDpsNumber: undefined, error: undefined };
  if (!/^\d{1,15}$/u.test(digits)) return { nextDpsNumber: undefined, error: 'Informe só números (até 15 dígitos).' };
  const value = Number(digits);
  if (value < params.upcoming) return { nextDpsNumber: undefined, error: `O número só pode aumentar: o próximo livre é ${params.upcoming}.` };
  return { nextDpsNumber: value, error: undefined };
}

const DPS_GENERAL_HINT = 'Só aumenta. Serve para pular números já usados por outro emissor.';

// An empty field keeps the counter; say which number that is, so the empty box is never read as "no number".
export function dpsNumberHint(params: { readonly raw: string; readonly upcoming: number }): string {
  return params.raw.trim() === '' ? `Vazio mantém o número atual: ${params.upcoming}. ${DPS_GENERAL_HINT}` : DPS_GENERAL_HINT;
}

const BLOCK_TEXT: Readonly<Record<string, string>> = {
  disabled: 'A emissão automática está desligada.',
  incomplete: 'Os dados fiscais estão incompletos.',
  no_certificate: 'A empresa não tem certificado digital A1 válido.',
  production_unconfirmed: 'A emissão em produção ainda não foi confirmada.',
  payment_test_mode: 'O pagamento da empresa está em modo de teste; ligue as chaves reais antes de emitir em produção.',
};

export function describeBlock(block: string | null): string | undefined {
  return block === null ? undefined : (BLOCK_TEXT[block] ?? undefined);
}

export type IbsCbsField = 'operationIndicatorCode' | 'taxSituationCode' | 'taxClassificationCode' | 'finalConsumerIndicator';
export type IbsCbsValues = Readonly<Record<IbsCbsField, string>>;
export type IbsCbsErrors = Partial<Record<IbsCbsField, string>>;

const IBS_CBS_RULES: Readonly<Record<IbsCbsField, { readonly pattern: RegExp; readonly message: string }>> = {
  operationIndicatorCode: { pattern: /^(\d{6})?$/u, message: 'Informe 6 dígitos' },
  taxSituationCode: { pattern: /^(\d{3})?$/u, message: 'Informe 3 dígitos' },
  taxClassificationCode: { pattern: /^(\d{6})?$/u, message: 'Informe 6 dígitos' },
  finalConsumerIndicator: { pattern: /^[01]?$/u, message: 'Use 0 ou 1' },
};

// Empty only fails at the gate ("Falta: …" after saving); anything typed must have the exact format the API requires.
export function checkIbsCbs(values: IbsCbsValues): IbsCbsErrors {
  const errors: IbsCbsErrors = {};
  for (const field of Object.keys(IBS_CBS_RULES) as IbsCbsField[]) {
    const rule = IBS_CBS_RULES[field];
    if (!rule.pattern.test(values[field].trim())) errors[field] = rule.message;
  }
  return errors;
}

// The API answers a rejected body as a list of { path, message }: keep the ones that name a known field so they show on the field.
export function serverFieldErrors(details: unknown): IbsCbsErrors {
  const errors: IbsCbsErrors = {};
  if (!Array.isArray(details)) return errors;
  for (const issue of details as readonly unknown[]) {
    const { path, message } = (issue ?? {}) as { path?: unknown; message?: unknown };
    if (typeof path === 'string' && typeof message === 'string' && path in IBS_CBS_RULES) errors[path as IbsCbsField] ??= message;
  }
  return errors;
}
