// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChipTone } from '@/ui/Chip';
import type { IconName } from '@/ui/Icon';

// Who took the money: the company's Stripe account (Asaas only on old charges), or the team at the front desk.
export const CHARGE_PROVIDER_LABEL: Readonly<Record<string, string>> = { stripe: 'Stripe', asaas: 'Asaas', manual: 'Balcão' };

export const CHARGE_PURPOSE_LABEL: Readonly<Record<string, string>> = { deposit: 'Sinal', full: 'Valor total', balance: 'Saldo', security_deposit: 'Caução', dishes: 'Pedido de pratos' };

// What the reservation's payment is doing now, in the team's words (state of `GET /reservations/:id/payment`).
export const PAYMENT_STATE_VIEW: Readonly<Record<string, { readonly label: string; readonly tone: ChipTone; readonly icon: IconName }>> = {
  none: { label: 'Sem cobrança', tone: 'gray', icon: 'minus' },
  charge_pending: { label: 'Gerando a cobrança', tone: 'amber', icon: 'clock' },
  charge_failed: { label: 'Cobrança não gerada', tone: 'red', icon: 'alert' },
  ready: { label: 'Aguardando pagamento', tone: 'amber', icon: 'clock' },
  clearing: { label: 'Pago, aguardando compensação', tone: 'teal', icon: 'clock' },
  paid: { label: 'Pago', tone: 'green', icon: 'check' },
  balance_due: { label: 'Sinal pago, saldo a pagar', tone: 'amber', icon: 'clock' },
  refunded: { label: 'Estornado', tone: 'red', icon: 'close' },
};

// Stable codes of a charge that was not made → what the team can do about it. Never the provider's own message.
const FAILURE_REASON_TEXT: Readonly<Record<string, string>> = {
  PAYMENT_CONFIG_INVALID: 'A Stripe recusou a chave ou um dado obrigatório. Confira a conexão em Empresa > Pagamento.',
  PAYMENT_PROVIDER_NOT_CONFIGURED: 'A empresa não tem conexão com a Stripe ativa. Conecte em Empresa > Pagamento.',
  PAYMENT_CONNECTION_UNAVAILABLE: 'A conexão com a Stripe deixou de valer depois da reserva. Teste a conexão em Empresa > Pagamento.',
  PAYMENT_PROVIDER_UNAVAILABLE: 'A Stripe não respondeu nas tentativas. Gere a cobrança de novo mais tarde.',
  PAYMENT_CHARGE_VALIDATION: 'Faltou um dado para a cobrança (o boleto precisa do CPF do hóspede).',
  PAYMENT_CHARGE_CONFLICT: 'Já existe uma cobrança desta reserva com outro valor. Confira as cobranças abaixo.',
};
const FAILURE_REASON_FALLBACK = 'A Stripe não gerou a cobrança. Confira a conexão em Empresa > Pagamento ou combine o pagamento com o hóspede.';

export function describeChargeFailure(reason: string | null | undefined): string {
  return (reason ? FAILURE_REASON_TEXT[reason] : undefined) ?? FAILURE_REASON_FALLBACK;
}
