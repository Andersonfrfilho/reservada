// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEFAULT_REMINDER_SETTINGS, formatBrl, formatCivilDateBr } from '@adatechnology/expense-contracts';
import type { ExpenseModule } from '@adatechnology/expense-module';
import { PermanentJobError, type JobHandler, type JobQueuePort } from '@adatechnology/job-queue-contracts';

import { POST_SALE_SEND_GAP_MS } from '@/modules/postSale/postSale.constant';
import type { EvolutionLinesService } from '@/modules/whatsapp/evolution/evolutionLines.service';
import { readLocalClock } from '@/shared/time/dates';

import { EXPENSE_TIME_ZONE } from './expenses.constant';

export const EXPENSE_REMINDER_JOB = 'expense_reminder';
const SETTINGS = { ...DEFAULT_REMINDER_SETTINGS, maxOverdueNotices: 0, enabledChannels: ['whatsapp'] as const };
const MAX_LISTED_ACCOUNTS = 15;

type ExpenseReminderDependencies = {
  readonly expenses: Pick<ExpenseModule['expenses'], 'listReminderCandidates'>;
  readonly lines: Pick<EvolutionLinesService, 'sendFromLine'>;
  readonly resolveRecipient: () => Promise<{ readonly tenantId: string; readonly phone: string } | undefined>;
  readonly now?: () => Date;
};

export function createExpenseReminderJob(dependencies: ExpenseReminderDependencies): {
  readonly schedule: (queue: Pick<JobQueuePort, 'schedule'>) => Promise<void>;
  readonly run: JobHandler;
} {
  const now = dependencies.now ?? (() => new Date());
  const dayOf = (date: Date) => readLocalClock({ now: date, timezone: EXPENSE_TIME_ZONE }).date;
  const candidatesOf = (companyId: string) => dependencies.expenses.listReminderCandidates({ companyId, settings: SETTINGS });

  return {
    async schedule(queue) {
      const recipient = await dependencies.resolveRecipient();
      if (!recipient || (await candidatesOf(recipient.tenantId)).length === 0) return;
      const runAt = now();
      const day = dayOf(runAt);
      await queue.schedule({ kind: EXPENSE_REMINDER_JOB, ownerRef: recipient.tenantId, runAt,
        reference: { type: EXPENSE_REMINDER_JOB, id: recipient.tenantId }, payload: { day },
        idempotencyKey: `${EXPENSE_REMINDER_JOB}:${recipient.tenantId}:${day}` });
    },
    async run({ job }) {
      const recipient = await dependencies.resolveRecipient();
      const day = dayOf(now());
      if (!recipient || recipient.tenantId !== job.ownerRef || job.payload?.day !== day) return;
      const candidates = await candidatesOf(recipient.tenantId);
      if (candidates.length === 0) return;

      const accounts = candidates.map(({ occurrence }) => occurrence).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const lines = accounts.slice(0, MAX_LISTED_ACCOUNTS).map((account) => {
        const due = account.dueDate === day ? 'vence hoje' : `vence em ${formatCivilDateBr(account.dueDate)}`;
        const name = account.expenseName.replace(/\s+/g, ' ').trim();
        return `• ${name} — ${formatBrl(account.expectedAmount)} (${due})`;
      });
      if (accounts.length > MAX_LISTED_ACCOUNTS) lines.push(`Mais ${accounts.length - MAX_LISTED_ACCOUNTS} no painel.`);
      const text = ['Gerente virtual · Contas a pagar', '', ...lines, '', 'Confira no painel em Financeiro → Contas a pagar.'].join('\n');
      const sent = await dependencies.lines.sendFromLine({ tenantId: recipient.tenantId, to: recipient.phone, text, gapMs: POST_SALE_SEND_GAP_MS }).catch(() => {
        // After an ambiguous provider error the message may already have reached the phone.
        throw new PermanentJobError('Não foi possível confirmar a entrega do lembrete pela linha Evolution');
      });
      if (!sent) throw new Error('Não foi possível enviar o lembrete de contas pela linha Evolution');
    },
  };
}
