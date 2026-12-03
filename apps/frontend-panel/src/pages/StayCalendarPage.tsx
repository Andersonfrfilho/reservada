// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import { listPackages } from '@/api/catalogApi';
import { fetchCalendarReservations, fetchStayCalendar, fetchStayHistory, fetchYearHolidays, STAY_RULE_KIND, type StayCalendar } from '@/api/stayRulesApi';
import { useResource } from '@/hooks/useResource';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import { BlockedDateDialog } from './stayCalendar/BlockedDateDialog';
import { DayOffDialog } from './stayCalendar/DayOffDialog';
import { SeasonDialog } from './stayCalendar/SeasonDialog';
import { StayHistory } from './stayCalendar/StayHistory';
import { StayRuleLists, type EditTarget } from './stayCalendar/StayRuleLists';
import { TestDatePanel } from './stayCalendar/TestDatePanel';
import { useStayRuleActions } from './stayCalendar/useStayRuleActions';
import { YearCalendar } from './stayCalendar/YearCalendar';
import '@/styles/suggestions.css';
import '@/styles/stayCalendar.css';

// Panel > Calendário e temporadas: seasons, staff days off and blocked dates over the package rules, the year at a glance,
// a date tester and the history of every change.
export function StayCalendarPage(): ReactNode {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [editing, setEditing] = useState<EditTarget | undefined>(undefined);
  const calendar = useResource(fetchStayCalendar, []);
  const reservations = useResource(() => fetchCalendarReservations(year), [year]);
  const yearHolidays = useResource(() => fetchYearHolidays(year), [year]);
  const holidays = useMemo(() => new Map((yearHolidays.data ?? []).map((holiday) => [holiday.date, holiday.name])), [yearHolidays.data]);
  const history = useResource(fetchStayHistory, []);
  const packages = useResource(listPackages, []);
  const actions = useStayRuleActions();
  const packageNames = useMemo(() => new Map((packages.data ?? []).map((item) => [item.id, item.name])), [packages.data]);

  function handleSaved(next: StayCalendar): void {
    calendar.setData(next);
    setEditing(undefined);
    history.reload();
  }

  async function handleRemove(params: Parameters<typeof actions.remove>[0]): Promise<void> {
    const next = await actions.remove(params);
    if (next) handleSaved(next);
  }

  const close = (): void => setEditing(undefined);
  return (
    <>
      <PageHeader title="Calendário e temporadas" subtitle="Regras de entrada e saída que valem por cima das regras de cada pacote, no site, no robô e no painel." />
      {calendar.isLoading && !calendar.data ? <LoadingState /> : null}
      {calendar.error ? <ErrorState message={calendar.error} onRetry={calendar.reload} /> : null}
      {calendar.data ? (
        <div className="stay-calendar-page">
          <YearCalendar year={year} calendar={calendar.data} reservations={reservations.data ?? []} holidays={holidays} onYearChange={setYear} />
          <TestDatePanel />
          <StayRuleLists calendar={calendar.data} packageNames={packageNames} onEdit={setEditing} onRemove={(params) => void handleRemove(params)} />
          <StayHistory entries={history.data ?? []} />
        </div>
      ) : null}
      {editing?.kind === STAY_RULE_KIND.SEASON ? <SeasonDialog key={editing.item?.id ?? 'new'} season={editing.item} onClose={close} onSaved={handleSaved} /> : null}
      {editing?.kind === STAY_RULE_KIND.DAY_OFF ? <DayOffDialog key={editing.item?.id ?? 'new'} dayOff={editing.item} onClose={close} onSaved={handleSaved} /> : null}
      {editing?.kind === STAY_RULE_KIND.BLOCKED_DATE ? <BlockedDateDialog key={editing.item?.id ?? 'new'} blocked={editing.item} onClose={close} onSaved={handleSaved} /> : null}
    </>
  );
}
