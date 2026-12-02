// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  OUTBOUND_FAILURE_TEXT, OUTBOUND_MAXIMUM_ATTEMPTS, OUTBOUND_STATE, OUTBOUND_STATUS, type OutboundFailureCode, type OutboundState,
} from './staffOutbound.constant';

export type OutboundJobRecord = {
  readonly id: string;
  readonly sessionId: string | null;
  readonly actorId: string | null;
  readonly body: string;
  readonly status: string;
  readonly attempts: number;
  readonly runAt: Date;
  readonly takenUntil: Date | null;
  readonly failureCode: string | null;
  readonly messageId: string | null;
  readonly createdAt: Date;
};

// What the panel reads next to a reply that is not delivered yet (state, plain label, reason, whether "Reenviar" applies).
export type OutboundDeliveryView = {
  readonly jobId: string;
  readonly state: OutboundState;
  readonly label: string;
  readonly attempts: number;
  readonly maximumAttempts: number;
  readonly nextAttemptAt?: string;
  readonly failureReason?: string;
  readonly canResend: boolean;
};

export function stateOf(params: { readonly job: OutboundJobRecord; readonly now: Date }): OutboundState {
  const { job, now } = params;
  if (job.status === OUTBOUND_STATUS.FAILED) return OUTBOUND_STATE.FAILED;
  if (job.takenUntil && job.takenUntil > now) return OUTBOUND_STATE.SENDING;
  return job.attempts > 0 ? OUTBOUND_STATE.RETRYING : OUTBOUND_STATE.PENDING;
}

function failureTextOf(code: string | null): string {
  return OUTBOUND_FAILURE_TEXT[code as OutboundFailureCode] ?? OUTBOUND_FAILURE_TEXT.exhausted;
}

const LABEL: Readonly<Record<Exclude<OutboundState, 'retrying' | 'failed'>, string>> = { pending: 'Na fila para envio', sending: 'Enviando' };

export function describeOutboundJob(params: { readonly job: OutboundJobRecord; readonly now: Date }): OutboundDeliveryView {
  const { job } = params;
  const state = stateOf(params);
  const base = { jobId: job.id, state, attempts: job.attempts, maximumAttempts: OUTBOUND_MAXIMUM_ATTEMPTS, canResend: state === OUTBOUND_STATE.FAILED };
  if (state === OUTBOUND_STATE.FAILED) return { ...base, label: 'Não enviada', failureReason: failureTextOf(job.failureCode) };
  if (state === OUTBOUND_STATE.RETRYING) {
    return { ...base, label: `Aguardando nova tentativa · ${job.attempts} de ${OUTBOUND_MAXIMUM_ATTEMPTS}`, nextAttemptAt: job.runAt.toISOString() };
  }
  return { ...base, label: LABEL[state] };
}
