// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ResourceTimeline, todayIsoDate, type TimelineItem, type TimelineRange } from '@adatechnology/resource-timeline-ui';
import '@adatechnology/resource-timeline-ui/styles.css';

import { errorMessage } from '@/api/http';
import { fetchReservationTimeline, type ReservationTimeline } from '@/api/reservationTimelineApi';
import { useRealtime } from '@/hooks/useRealtime';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState } from '@/ui/StateViews';

import { ReservationDetail } from './reservations/ReservationDetail';
import { reservationIdOfItem, timelineToItems, timelineToMarkers, TIMELINE_STATUSES } from './agenda/timelineMapping';
import '@/styles/agenda.css';

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';
const MESSAGES = { resourceHeader: 'Unidade' } as const;

// Panel > Agenda: spaces x days with holds (and their countdown), confirmed stays, portal bookings, manual blocks and holidays;
// a list per day on the phone. The grid is the SDK's `resource-timeline-ui`; the mapping from reservation to bar is `timelineMapping`.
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

  const reload = useCallback((): void => { if (rangeRef.current) load(rangeRef.current); }, [load]);
  useRealtime((eventName) => { if (eventName === 'reservation') reload(); });

  const items = useMemo(() => (timeline ? timelineToItems(timeline) : []), [timeline]);
  const markers = useMemo(() => (timeline ? timelineToMarkers(timeline) : []), [timeline]);

  function handleItemClick(item: TimelineItem): void {
    const reservationId = reservationIdOfItem(item.id);
    if (!reservationId) return;
    setOpenId(reservationId);
    setOpenCode(item.label);
  }

  return (
    <>
      <PageHeader title="Agenda" subtitle="Quem ocupa cada unidade em cada dia: pré-reservas com o tempo que falta, reservas confirmadas, reservas de portais, bloqueios e feriados." />
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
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
      {openId ? (
        <ReservationDetail
          reservationId={openId} refreshToken={0} onClose={() => setOpenId(undefined)} onChanged={reload}
          onEdit={() => navigate(`/reservas?q=${encodeURIComponent(openCode)}`)}
        />
      ) : null}
    </>
  );
}
