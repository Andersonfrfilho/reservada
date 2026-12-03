// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PaymentConnectionEnvironment, PaymentConnectionTestStatus } from '@/api/paymentConnectionApi';

export const ENVIRONMENT_LABEL: Readonly<Record<PaymentConnectionEnvironment, string>> = { sandbox: 'Sandbox (testes)', production: 'Produção' };

export type TestOutcome = { readonly isOk: boolean; readonly message: string };

const TEST_OUTCOME: Readonly<Record<PaymentConnectionTestStatus, TestOutcome>> = {
  valid: { isOk: true, message: 'O Asaas aceitou a chave.' },
  rejected: { isOk: false, message: 'O Asaas recusou a chave. Confira se ela é da conta certa e do ambiente certo.' },
  unreachable: { isOk: false, message: 'Não foi possível falar com o Asaas agora. Tente de novo em instantes.' },
};

export function describeTestStatus(status: PaymentConnectionTestStatus | null): TestOutcome | undefined {
  return status ? TEST_OUTCOME[status] : undefined;
}
