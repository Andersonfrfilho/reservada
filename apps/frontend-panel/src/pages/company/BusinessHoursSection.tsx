// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useAuth } from '@/auth/AuthContext';
import { WEEKDAY_LONG } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { dayProblem, exceptionProblem } from './businessHours/businessHoursModel';
import { ExceptionRow } from './businessHours/ExceptionRow';
import { useBusinessHoursForm } from './businessHours/useBusinessHoursForm';
import { WeekdayRow } from './businessHours/WeekdayRow';

import '@/styles/businessHours.css';

// Self-contained editor: the Empresa page mounts it as its "Horário" tab (id "horario" is the hash target of the old route).
export function BusinessHoursSection(): ReactNode {
  const { staff } = useAuth();
  const toast = useToast();
  const form = useBusinessHoursForm({ onSaved: () => toast.success('Horário salvo.'), onFailed: (message) => toast.error(message) });
  const { resource, draft } = form;

  if (resource.isLoading && !resource.data) return <LoadingState />;
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;

  return (
    <section id="horario" className="bh" aria-label="Horário de atendimento">
      <div className="card bh-card">
        <header className="bh-head">
          <h2>Semana</h2>
          <p className="muted">Quando a equipe atende · fuso {staff?.tenant.timezone ?? 'America/Sao_Paulo'}</p>
        </header>
        <div className="bh-list">
          {WEEKDAY_LONG.map((label, weekday) => {
            const day = draft.days[weekday];
            if (!day) return null;
            return (
              <WeekdayRow key={label} label={label} day={day} problem={dayProblem(day)} onToggle={(isOpen) => form.toggleDay(weekday, isOpen)}
                onIntervals={(intervals) => form.setDayIntervals(weekday, intervals)}
                onCopy={(scope) => { form.copyToDays(weekday, scope); toast.success(`${label} copiado.`); }} />
            );
          })}
        </div>
      </div>

      <div className="card bh-card">
        <header className="bh-head bh-head-split">
          <div>
            <h2>Datas especiais</h2>
            <p className="muted">Feriados e dias com horário diferente</p>
          </div>
          <button type="button" className="btn btn-secondary btn-small" onClick={form.addException}><Icon name="plus" />Adicionar data</button>
        </header>
        {draft.exceptions.length === 0 ? (
          <p className="bh-empty muted"><Icon name="calendar" />Nenhuma data especial.</p>
        ) : (
          <ul className="bh-exceptions">
            {draft.exceptions.map((exception) => (
              <ExceptionRow key={exception.id} exception={exception} problem={exceptionProblem({ exception, all: draft.exceptions })}
                onChange={(change) => form.patchException(exception.id, change)} onRemove={() => form.removeException(exception.id)} />
            ))}
          </ul>
        )}
      </div>

      <div className="bh-savebar">
        {form.isDirty ? <Chip tone="amber"><Icon name="edit" />Alterações não salvas</Chip> : <Chip tone="green"><Icon name="check" />Tudo salvo</Chip>}
        <button type="button" className="btn btn-primary" aria-busy={form.isSaving} disabled={form.isSaving || !form.isDirty || form.isInvalid} onClick={() => void form.save()}>
          <Icon name="check" />{form.isSaving ? 'Salvando…' : 'Salvar horário'}
        </button>
      </div>
    </section>
  );
}
