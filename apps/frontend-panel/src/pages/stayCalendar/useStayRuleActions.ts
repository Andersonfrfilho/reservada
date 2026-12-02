// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { errorMessage } from '@/api/http';
import {
  checkStayConflicts, deleteStayRule, saveStayRule, type StayCalendar, type StayConflict, type StayRuleInput, type StayRuleKind,
} from '@/api/stayRulesApi';
import { useConfirm } from '@/ui/ConfirmProvider';
import { useToast } from '@/ui/Toast';

const LISTED_CONFLICTS = 5;

function formatDate(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

export function describeConflicts(conflicts: readonly StayConflict[]): string {
  const lines = conflicts.slice(0, LISTED_CONFLICTS).map((conflict) => `• ${conflict.code} — ${conflict.packageName}, ${formatDate(conflict.checkIn)}${conflict.checkOut ? ` a ${formatDate(conflict.checkOut)}` : ''}: ${conflict.reason}`);
  const more = conflicts.length > LISTED_CONFLICTS ? [`… e mais ${conflicts.length - LISTED_CONFLICTS}`] : [];
  return [...lines, ...more, '', 'As reservas já confirmadas não mudam; só novos pedidos seguem a regra.'].join('\n');
}

export type StayRuleActions = {
  readonly save: (params: { readonly kind: StayRuleKind; readonly ruleId?: string | undefined; readonly rule: StayRuleInput }) => Promise<StayCalendar | undefined>;
  readonly remove: (params: { readonly kind: StayRuleKind; readonly ruleId: string; readonly name: string }) => Promise<StayCalendar | undefined>;
};

// Save and delete with a warning first when confirmed reservations would contradict the new calendar.
export function useStayRuleActions(): StayRuleActions {
  const toast = useToast();
  const confirm = useConfirm();

  async function confirmConflicts(conflicts: readonly StayConflict[]): Promise<boolean> {
    if (conflicts.length === 0) return true;
    const title = conflicts.length === 1 ? '1 reserva confirmada contradiz a regra' : `${conflicts.length} reservas confirmadas contradizem a regra`;
    return confirm({ title, message: describeConflicts(conflicts), confirmLabel: 'Salvar mesmo assim', isDestructive: false });
  }

  async function save(params: { readonly kind: StayRuleKind; readonly ruleId?: string | undefined; readonly rule: StayRuleInput }): Promise<StayCalendar | undefined> {
    try {
      if (!(await confirmConflicts(await checkStayConflicts(params)))) return undefined;
      const calendar = await saveStayRule(params);
      toast.success(params.ruleId ? 'Regra salva.' : 'Regra criada.');
      return calendar;
    } catch (caught) {
      toast.error(errorMessage(caught));
      return undefined;
    }
  }

  async function remove(params: { readonly kind: StayRuleKind; readonly ruleId: string; readonly name: string }): Promise<StayCalendar | undefined> {
    try {
      const conflicts = await checkStayConflicts({ kind: params.kind, ruleId: params.ruleId, isRemoval: true });
      const message = conflicts.length > 0 ? describeConflicts(conflicts) : `"${params.name}" deixa de valer no site e no robô. As reservas já feitas não mudam.`;
      if (!(await confirm({ title: 'Apagar a regra?', message, confirmLabel: 'Apagar', isDestructive: true }))) return undefined;
      const calendar = await deleteStayRule(params);
      toast.success('Regra apagada.');
      return calendar;
    } catch (caught) {
      toast.error(errorMessage(caught));
      return undefined;
    }
  }

  return { save, remove };
}
