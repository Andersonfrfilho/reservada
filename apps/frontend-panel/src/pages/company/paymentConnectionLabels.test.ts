// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeCandidateTestStatus, describeTestStatus, ENVIRONMENT_LABEL } from './paymentConnectionLabels';

describe('payment connection labels', () => {
  test('only an accepted key is ok; refused and unreachable say what to do', () => {
    expect(describeTestStatus('valid')?.isOk).toBe(true);
    expect(describeTestStatus('rejected')).toMatchObject({ isOk: false, message: expect.stringContaining('recusou') });
    expect(describeTestStatus('unreachable')).toMatchObject({ isOk: false, message: expect.stringContaining('Tente de novo') });
    expect(describeTestStatus(null)).toBeUndefined();
  });

  test('a typed key says it was not saved, and that a refused one leaves the stored key alone', () => {
    expect(describeCandidateTestStatus('valid')).toMatchObject({ isOk: true, message: expect.stringContaining('Salvar') });
    expect(describeCandidateTestStatus('rejected')).toMatchObject({ isOk: false, message: expect.stringContaining('continua a mesma') });
    expect(describeCandidateTestStatus('unreachable').message).toContain('não foi guardada');
  });

  test('names both environments in pt-BR, never the raw value', () => {
    expect(ENVIRONMENT_LABEL.sandbox).toContain('Sandbox');
    expect(ENVIRONMENT_LABEL.production).toBe('Produção');
  });
});
