// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const CONTINGENCY_REASON = {
  FLOW_ERROR: 'flow_error',
  JOB_EXHAUSTED: 'job_exhausted',
  UNANSWERED: 'unanswered',
} as const;
export type ContingencyReason = (typeof CONTINGENCY_REASON)[keyof typeof CONTINGENCY_REASON];

export const CONTINGENCY_STATUS = {
  PENDING: 'pending',
  SENT: 'sent',
  SKIPPED: 'skipped',
  UNSENDABLE: 'unsendable',
} as const;

export const CONTINGENCY_OUTCOME = {
  SENT: 'sent',
  ALREADY_HANDLED: 'already-handled',
  HUMAN_ANSWERED: 'human-answered',
  UNSENDABLE: 'unsendable',
  SEND_FAILED: 'send-failed',
  NOTHING_TO_ANSWER: 'nothing-to-answer',
} as const;
export type ContingencyOutcome = (typeof CONTINGENCY_OUTCOME)[keyof typeof CONTINGENCY_OUTCOME];

export const CONTINGENCY_MAXIMUM_ATTEMPTS = 3;
export const CONTINGENCY_LEASE_SECONDS = 60;
export const CONTINGENCY_NOTICE_TITLE = 'Cliente sem resposta do robô';
export const CONTINGENCY_NOTICE_MESSAGE = 'O robô não conseguiu responder. O cliente recebeu um aviso e a conversa está com a equipe.';
