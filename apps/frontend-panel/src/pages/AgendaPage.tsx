// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ResourceTimeline, todayIsoDate, type TimelineItem, type TimelineRange } from '@adatechnology/resource-timeline-ui';
import '@adatechnology/resource-timeline-ui/styles.css';

import { errorMessage } from '@/api/http';
import { fetchAgendaOverview, fetchReservationTimeline, type AgendaOverviewEntry, type ReservationTimeline } from '@/api/reservationTimelineApi';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState } from '@/ui/StateViews';

import { ReservationDetail } from './reservations/ReservationDetail';
import { AgendaDayLegend } from './agenda/AgendaDayLegend';
import { AgendaLists } from './agenda/AgendaLists';
import { AgendaSummary } from './agenda/AgendaSummary';
import { reservationIdOfItem, timelineToItems, timelineToMarkers, TIMELINE_STATUSES } from './agenda/timelineMapping';
import '@/styles/agenda.css';

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';
const MESSAGES = { resourceHeader: 'Unidade' } as const;

// Panel > Agenda: a summary of the period, spaces x days (holds with their countdown, confirmed stays, portal bookings, blocks) with
// the days coloured by holiday and demand, and the lists the team acts on (arrivals/departures, holds, portals, special dates).
// A list per day on the phone. The grid is the SDK's `resource-timeline-ui`; the mapping from reservation to bar is `timelineMapping`.
export function AgendaPage(): ReactNode {
  const navigate = useNavigate();
  const [timeline, setTimeline] = useState<ReservationTimeline | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const [openCode, setOpenCode] = useState('');
  const rangeRef = useRef<TimelineRange | undefined>(undefined);

  const load = useCallback((range: TimelineRange): void => {
    rangeRef.current = range;
    fetchReservationTimeline({ from: range.start, to: range.end })
      .then((result) => { setTimeline(result); setError(undefined); })
      .catch((caught: unknown) => setError(errorMessage(caught)));
  }, []);

  const overview = useResource(fetchAgendaOverview, []);
  const reloadOverview = overview.reload;
  const reload = useCallback((): void => {
    if (rangeRef.current) load(rangeRef.current);
    reloadOverview();
  }, [load, reloadOverview]);
  useRealtime((eventName) => { if (eventName === 'reservation') reload(); });

  const items = useMemo(() => (timeline ? timelineToItems(timeline) : []), [timeline]);
  const markers = useMemo(() => (timeline ? timelineToMarkers(timeline) : []), [timeline]);

  function handleEntryOpen(entry: AgendaOverviewEntry): void {
    setOpenId(entry.reservationId);
    setOpenCode(entry.code);
  }

  function handleItemClick(item: TimelineItem): void {
    const reservationId = reservationIdOfItem(item.id);
    if (!reservationId) return;
    setOpenId(reservationId);
    setOpenCode(item.label);
  }

  return (
    <>
      <PageHeader title="Agenda" subtitle="Quem ocupa cada unidade em cada dia, os feriados e os dias de procura alta." />
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <AgendaSummary timeline={timeline} overview={overview.data} />
      <AgendaDayLegend />
      <div className="agenda-page">
        <ResourceTimeline
          resources={timeline?.resources ?? []}
          items={items}
          statuses={TIMELINE_STATUSES}
          dayMarkers={markers}
          timeZone={BUSINESS_TIME_ZONE}
          messages={MESSAGES}
          defaultAnchor={todayIsoDate(new Date(), BUSINESS_TIME_ZONE)}
          onItemClick={handleItemClick}
          onRangeChange={load}
        />
      </div>
      {overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : null}
      <AgendaLists overview={overview.data} markers={timeline?.markers ?? []} onOpen={handleEntryOpen} />
      {openId ? (
        <ReservationDetail
          reservationId={openId} refreshToken={0} onClose={() => setOpenId(undefined)} onChanged={reload}
          onEdit={() => navigate(`/reservas?q=${encodeURIComponent(openCode)}`)}
        />
      ) : null}
    </>
  );
}
