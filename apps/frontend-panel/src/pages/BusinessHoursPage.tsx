// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { getBusinessHours, saveBusinessHours } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { BusinessHoursEntry } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { WEEKDAY_LONG } from '@/lib/labels';
import { Toggle } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/settings.css';

type DayState = { isOpen: boolean; opensAt: string; closesAt: string };

const DEFAULT_DAY: DayState = { isOpen: false, opensAt: '08:00', closesAt: '18:00' };

function toDays(entries: BusinessHoursEntry[]): DayState[] {
  return WEEKDAY_LONG.map((_label, weekday) => {
    const entry = entries.find((candidate) => candidate.weekday === weekday);
    return entry ? { isOpen: true, opensAt: entry.opensAt, closesAt: entry.closesAt } : { ...DEFAULT_DAY };
  });
}

export function BusinessHoursPage(): ReactNode {
  const { staff } = useAuth();
  const toast = useToast();
  const resource = useResource(getBusinessHours, []);
  const [days, setDays] = useState<DayState[]>(toDays([]));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (resource.data) setDays(toDays(resource.data.entries));
  }, [resource.data]);

  function patchDay(weekday: number, change: Partial<DayState>): void {
    setDays((current) => current.map((day, index) => (index === weekday ? { ...day, ...change } : day)));
  }

  const invalidWeekday = days.findIndex((day) => day.isOpen && (!day.opensAt || !day.closesAt || day.opensAt >= day.closesAt));

  async function handleSave(): Promise<void> {
    if (invalidWeekday >= 0) return;
    setIsSaving(true);
    try {
      const entries = days.flatMap((day, weekday) => (day.isOpen ? [{ weekday, opensAt: day.opensAt, closesAt: day.closesAt }] : []));
      resource.setData(await saveBusinessHours(entries));
      toast.success('Horário salvo.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Horário de atendimento" subtitle={`Quando a equipe responde. Fuso do estabelecimento: ${staff?.tenant.timezone ?? 'America/Sao_Paulo'}.`} />
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error && !resource.data ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data ? (
        <>
          <div className="hours-list">
            {WEEKDAY_LONG.map((label, weekday) => {
              const day = days[weekday] ?? DEFAULT_DAY;
              return (
                <div key={label} className="hours-row">
                  <Toggle label={label} isChecked={day.isOpen} onChange={(isOpen) => patchDay(weekday, { isOpen })} />
                  <div className={day.isOpen ? 'hours-times' : 'hours-times is-closed'}>
                    <input type="time" aria-label={`${label}: abre às`} value={day.opensAt} disabled={!day.isOpen} onChange={(event) => patchDay(weekday, { opensAt: event.target.value })} />
                    <span>às</span>
                    <input type="time" aria-label={`${label}: fecha às`} value={day.closesAt} disabled={!day.isOpen} onChange={(event) => patchDay(weekday, { closesAt: event.target.value })} />
                    {day.isOpen ? null : <span className="muted">Fechado</span>}
                  </div>
                </div>
              );
            })}
          </div>
          {invalidWeekday >= 0 ? <p className="form-error" role="alert">{WEEKDAY_LONG[invalidWeekday]}: o horário de abrir precisa ser antes do de fechar.</p> : null}
          <div className="sticky-save"><button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || invalidWeekday >= 0} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar horário'}</button></div>
        </>
      ) : null}
    </>
  );
}
