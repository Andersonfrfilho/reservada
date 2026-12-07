// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PaymentConnectionEnvironment, PaymentConnectionTestStatus } from '@/api/stripeConnectionApi';

export const ENVIRONMENT_LABEL: Readonly<Record<PaymentConnectionEnvironment, string>> = { sandbox: 'Modo de teste', production: 'Produção' };

export type TestOutcome = { readonly isOk: boolean; readonly message: string };

const STRIPE_TEST_OUTCOME: Readonly<Record<PaymentConnectionTestStatus, TestOutcome>> = {
  valid: { isOk: true, message: 'A Stripe aceitou a chave.' },
  rejected: { isOk: false, message: 'A Stripe recusou a chave. Confira se ela é da conta certa e do modo certo (teste ou produção).' },
  unreachable: { isOk: false, message: 'Não foi possível falar com a Stripe agora. Tente de novo em instantes.' },
};

export function describeStripeTestStatus(status: PaymentConnectionTestStatus | null): TestOutcome | undefined {
  return status ? STRIPE_TEST_OUTCOME[status] : undefined;
}
