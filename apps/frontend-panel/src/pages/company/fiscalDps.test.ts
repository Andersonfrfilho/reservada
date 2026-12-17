// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { checkDpsNumber, checkIbsCbs, describeBlock, dpsNumberHint, serverFieldErrors } from './fiscalDps';

describe('checkDpsNumber', () => {
  test('unchanged or empty is not sent', () => {
    expect(checkDpsNumber({ raw: '', upcoming: 10 })).toEqual({ nextDpsNumber: undefined, error: undefined });
    expect(checkDpsNumber({ raw: '10', upcoming: 10 })).toEqual({ nextDpsNumber: undefined, error: undefined });
  });
  test('a higher value is sent', () => {
    expect(checkDpsNumber({ raw: '250', upcoming: 10 })).toEqual({ nextDpsNumber: 250, error: undefined });
  });
  test('a lower value or garbage is an error', () => {
    expect(checkDpsNumber({ raw: '3', upcoming: 10 }).error).toContain('só pode aumentar');
    expect(checkDpsNumber({ raw: '1a', upcoming: 10 }).error).toContain('só números');
  });
});

describe('describeBlock', () => {
  test('payment test mode has its text', () => {
    expect(describeBlock('payment_test_mode')).toBe('O pagamento da empresa está em modo de teste; ligue as chaves reais antes de emitir em produção.');
    expect(describeBlock(null)).toBeUndefined();
    expect(describeBlock('other')).toBeUndefined();
  });
});

describe('dpsNumberHint', () => {
  test('an empty field names the number that stays in force', () => {
    expect(dpsNumberHint({ raw: '', upcoming: 739 })).toContain('739');
    expect(dpsNumberHint({ raw: '   ', upcoming: 739 })).toContain('Vazio mantém');
  });
  test('a filled field keeps the general hint', () => {
    expect(dpsNumberHint({ raw: '800', upcoming: 739 })).toBe('Só aumenta. Serve para pular números já usados por outro emissor.');
  });
});

describe('checkIbsCbs', () => {
  const ok = { operationIndicatorCode: '100301', taxSituationCode: '000', taxClassificationCode: '000001', finalConsumerIndicator: '1' };
  test('valid and empty values pass', () => {
    expect(checkIbsCbs(ok)).toEqual({});
    expect(checkIbsCbs({ operationIndicatorCode: '', taxSituationCode: '', taxClassificationCode: '', finalConsumerIndicator: '' })).toEqual({});
  });
  test('wrong lengths name the field', () => {
    const errors = checkIbsCbs({ operationIndicatorCode: '100', taxSituationCode: '00', taxClassificationCode: '1', finalConsumerIndicator: '2' });
    expect(errors.operationIndicatorCode).toBe('Informe 6 dígitos');
    expect(errors.taxSituationCode).toBe('Informe 3 dígitos');
    expect(errors.taxClassificationCode).toBe('Informe 6 dígitos');
    expect(errors.finalConsumerIndicator).toBe('Use 0 ou 1');
  });
});

describe('serverFieldErrors', () => {
  test('maps known paths and ignores the rest', () => {
    expect(serverFieldErrors([{ path: 'operationIndicatorCode', message: 'Inválido' }, { path: 'other', message: 'x' }])).toEqual({ operationIndicatorCode: 'Inválido' });
    expect(serverFieldErrors({ field: 'x' })).toEqual({});
    expect(serverFieldErrors(undefined)).toEqual({});
  });
});
