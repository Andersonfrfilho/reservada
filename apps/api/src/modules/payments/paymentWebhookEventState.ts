// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { WEBHOOK_EVENT_STATUS, type WebhookEventStatus } from '@adatechnology/payment-module';

export const WEBHOOK_AUTO_RETRY_MAX_ATTEMPTS = 10;
export const WEBHOOK_AUTO_RETRY_BACKOFF_CAP_MINUTES = 360;
// The charge module writes this prefix when the notice's value is below the charge (follow-up for the SDK: a typed code instead of a prefix).
const AMOUNT_MISMATCH_PREFIX = 'valor divergente';
// The verifier writes this when the account received less than the charge: the same case, caught before the module.
const BELOW_CHARGE_MARK = 'provider value is below the charge';
const NOT_CONFIRMED_MARK = 'payment not confirmed by the provider';
const UNVERIFIABLE_MARK = 'payment could not be verified';

export const WEBHOOK_EVENT_STATE = {
  QUEUED: 'queued', DONE: 'done', IGNORED: 'ignored', UNMATCHED: 'unmatched', AMOUNT_MISMATCH: 'amount_mismatch', FAILED: 'failed',
  PROVIDER_NOT_CONFIRMING: 'provider_not_confirming', PROVIDER_UNREACHABLE: 'provider_unreachable', SETTLEMENT_PENDING: 'settlement_pending',
} as const;
export type WebhookEventState = (typeof WEBHOOK_EVENT_STATE)[keyof typeof WEBHOOK_EVENT_STATE];

// Plain language for the team; never the stored error text (it is for logs and may echo provider text).
const REASON: Readonly<Record<WebhookEventState, string>> = {
  queued: 'Na fila para ser processado.',
  done: 'Processado.',
  ignored: 'Aviso de um tipo que não altera reservas.',
  unmatched: 'Nenhuma cobrança do Reservada casa com este aviso (ainda).',
  amount_mismatch: 'O valor do aviso é menor que o da cobrança. Confira o pagamento na Stripe antes de reprocessar.',
  failed: 'O processamento falhou.',
  provider_not_confirming: 'A Stripe ainda não confirma este pagamento. A cobrança e a reserva não foram alteradas.',
  provider_unreachable: 'Não foi possível consultar a Stripe agora. A reserva ainda não foi confirmada.',
  settlement_pending: 'O pagamento foi registrado, mas a reserva ainda não foi atualizada.',
};

export type WebhookEventFacts = { readonly status: WebhookEventStatus; readonly hookedAt: Date | null; readonly lastError: string | null; readonly attempts: number };
export type WebhookEventDescription = { readonly state: WebhookEventState; readonly reason: string; readonly isGivenUp: boolean; readonly canReprocess: boolean };

function stateOf(event: WebhookEventFacts): WebhookEventState {
  const error = event.lastError ?? '';
  switch (event.status) {
    case WEBHOOK_EVENT_STATUS.RECEIVED: return WEBHOOK_EVENT_STATE.QUEUED;
    case WEBHOOK_EVENT_STATUS.IGNORED: return WEBHOOK_EVENT_STATE.IGNORED;
    case WEBHOOK_EVENT_STATUS.UNMATCHED: return WEBHOOK_EVENT_STATE.UNMATCHED;
    case WEBHOOK_EVENT_STATUS.FAILED:
      if (error.startsWith(AMOUNT_MISMATCH_PREFIX) || error.includes(BELOW_CHARGE_MARK)) return WEBHOOK_EVENT_STATE.AMOUNT_MISMATCH;
      if (error.includes(NOT_CONFIRMED_MARK)) return WEBHOOK_EVENT_STATE.PROVIDER_NOT_CONFIRMING;
      return error.includes(UNVERIFIABLE_MARK) ? WEBHOOK_EVENT_STATE.PROVIDER_UNREACHABLE : WEBHOOK_EVENT_STATE.FAILED;
    default:
      return event.hookedAt ? WEBHOOK_EVENT_STATE.DONE : WEBHOOK_EVENT_STATE.SETTLEMENT_PENDING;
  }
}

const SETTLED_STATES: ReadonlySet<WebhookEventState> = new Set([WEBHOOK_EVENT_STATE.DONE, WEBHOOK_EVENT_STATE.IGNORED]);

export function describeWebhookEvent(event: WebhookEventFacts): WebhookEventDescription {
  const state = stateOf(event);
  const isSettled = SETTLED_STATES.has(state);
  const isGivenUp = !isSettled && state !== WEBHOOK_EVENT_STATE.QUEUED && (state === WEBHOOK_EVENT_STATE.AMOUNT_MISMATCH || event.attempts >= WEBHOOK_AUTO_RETRY_MAX_ATTEMPTS);
  return { state, reason: REASON[state], isGivenUp, canReprocess: !isSettled };
}
