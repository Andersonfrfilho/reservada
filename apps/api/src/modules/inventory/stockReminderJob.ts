// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler, type JobQueuePort } from '@adatechnology/job-queue-contracts';

import { POST_SALE_SEND_GAP_MS } from '@/modules/postSale/postSale.constant';
import type { EvolutionLinesService } from '@/modules/whatsapp/evolution/evolutionLines.service';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import type { StockService } from './stock.service';

export const STOCK_REMINDER_JOB = 'stock_replenishment_reminder';
const CHECK_IN_LOOKAHEAD_DAYS = 1;
const MAX_MESSAGE_LENGTH = 3_500;
const quantityFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const label = (text: string): string => text.replace(/\s+/g, ' ').trim();
const quantityText = (quantity: number, unit: string): string => `${quantityFormatter.format(quantity / 1_000)} ${label(unit)}`;

type StockSnapshot = Awaited<ReturnType<StockService['replenishmentSnapshot']>>;
type OperationsRecipient = { readonly tenantId: string; readonly phone: string; readonly timezone: string };

function clipSection(lines: string[], limit: number): string[] {
  const shown: string[] = [];
  let length = 32;
  for (const line of lines) {
    length += line.length + 1;
    if (length > limit) return [...shown, 'Há mais itens no painel.'];
    shown.push(line);
  }
  return shown;
}

export function renderStockReminder(snapshot: StockSnapshot, today: string): string | undefined {
  const items = new Map(snapshot.items.map((item) => [item.id, item]));
  const plans = new Map(snapshot.plans.map((plan) => [plan.resourceId, plan.lines]));
  const openChecks = new Set(snapshot.openChecks.map((check) => check.resourceId));
  const balances = new Map(snapshot.balances.map((balance) => [`${balance.itemId}:${balance.resourceId ?? 'depot'}`, balance.quantity]));
  const depot = new Map(snapshot.items.map((item) => [item.id, balances.get(`${item.id}:depot`) ?? 0]));
  const available = new Map(depot);
  const reported = new Set<string>();
  const arrivals: string[] = [];

  // Allocate the same depot stock only once, starting with the earliest arrivals.
  for (const arrival of snapshot.arrivals) {
    const plan = plans.get(arrival.resourceId);
    if (!plan?.length) continue;
    if (reported.has(arrival.resourceId)) continue;
    reported.add(arrival.resourceId);
    const intro = `• ${label(arrival.chalet)} · entrada ${arrival.day === today ? 'hoje' : 'amanhã'}`;
    if (openChecks.has(arrival.resourceId)) {
      arrivals.push(`${intro}\n  Concluir a conferência da saída anterior para calcular a reposição.`);
      continue;
    }
    arrivals.push(intro);
    for (const line of plan) {
      const item = items.get(line.itemId);
      if (!item) continue;
      const chaletBalance = balances.get(`${item.id}:${arrival.resourceId}`) ?? 0;
      const verify = Math.min(chaletBalance, line.quantity);
      const missing = line.quantity - verify;
      const separate = Math.min(missing, available.get(item.id) ?? 0);
      const buy = missing - separate;
      available.set(item.id, (available.get(item.id) ?? 0) - separate);
      const actions = [
        verify > 0 ? `conferir ${quantityText(verify, item.unit)}` : '',
        separate > 0 ? `separar ${quantityText(separate, item.unit)}` : '',
        buy > 0 ? `comprar ${quantityText(buy, item.unit)}` : '',
      ].filter(Boolean);
      arrivals.push(`  ${label(item.name)} — ${actions.join(' / ')}`);
    }
  }

  const low = snapshot.items.flatMap((item) => {
    const current = depot.get(item.id) ?? 0;
    return current < item.minimum
      ? [`• ${label(item.name)} — saldo ${quantityText(current, item.unit)} / mínimo ${quantityText(item.minimum, item.unit)}`]
      : [];
  });
  if (!arrivals.length && !low.length) return undefined;

  const header = 'Gerente virtual · Reposição';
  const footer = 'Confira no painel em Operação → Estoque e chalés.';
  const space = MAX_MESSAGE_LENGTH - header.length - footer.length - 8;
  const stockSpace = arrivals.length && low.length ? Math.floor(space / 3) : space;
  const arrivalsSpace = low.length ? space - stockSpace : space;
  const arrivalsSection = arrivals.length ? clipSection(['Entradas de hoje e amanhã', ...arrivals], arrivalsSpace).join('\n') : '';
  const stockSection = low.length ? clipSection(['Depósito abaixo do mínimo', ...low], stockSpace).join('\n') : '';
  return [header, arrivalsSection, stockSection, footer].filter(Boolean).join('\n\n');
}

export function createStockReminderJob(dependencies: {
  readonly stock: Pick<StockService, 'replenishmentSnapshot'>;
  readonly lines: Pick<EvolutionLinesService, 'sendFromLine'>;
  readonly resolveRecipient: () => Promise<OperationsRecipient | undefined>;
  readonly now?: () => Date;
}): { readonly schedule: (queue: Pick<JobQueuePort, 'schedule'>) => Promise<void>; readonly run: JobHandler } {
  const now = dependencies.now ?? (() => new Date());
  const dayOf = (recipient: OperationsRecipient, instant: Date) => readLocalClock({ now: instant, timezone: recipient.timezone }).date;
  async function messageFor(tenantId: string, day: string): Promise<string | undefined> {
    const through = addDaysToIso({ isoDate: day, days: CHECK_IN_LOOKAHEAD_DAYS });
    return renderStockReminder(await dependencies.stock.replenishmentSnapshot(tenantId, day, through), day);
  }
  return {
    async schedule(queue) {
      const recipient = await dependencies.resolveRecipient();
      if (!recipient) return;
      const runAt = now();
      const day = dayOf(recipient, runAt);
      if (!await messageFor(recipient.tenantId, day)) return;
      await queue.schedule({ kind: STOCK_REMINDER_JOB, ownerRef: recipient.tenantId, runAt, payload: { day },
        reference: { type: STOCK_REMINDER_JOB, id: recipient.tenantId }, idempotencyKey: `${STOCK_REMINDER_JOB}:${recipient.tenantId}:${day}` });
    },
    async run({ job }) {
      const recipient = await dependencies.resolveRecipient();
      if (!recipient || recipient.tenantId !== job.ownerRef) return;
      const day = dayOf(recipient, now());
      if (job.payload.day !== day) return;
      const text = await messageFor(recipient.tenantId, day);
      if (!text) return;
      const sent = await dependencies.lines.sendFromLine({ tenantId: recipient.tenantId, to: recipient.phone, text, gapMs: POST_SALE_SEND_GAP_MS }).catch(() => {
        throw new PermanentJobError('Não foi possível confirmar a entrega do aviso de reposição pela linha Evolution');
      });
      if (!sent) throw new Error('Nenhuma linha Evolution conectada para o aviso de reposição');
    },
  };
}
