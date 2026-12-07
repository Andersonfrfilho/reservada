// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { AgendaOverview, ReservationTimeline } from '@/api/reservationTimelineApi';
import { Icon, type IconName } from '@/ui/Icon';
import { Tooltip } from '@/ui/Tooltip';

import { countDaysOfKinds, describeHoldDeadline, periodOccupancy } from './agendaInsights';

type CardProps = { readonly icon: IconName; readonly title: string; readonly value: string; readonly detail: string; readonly hint: string; readonly tone: string };

function SummaryCard({ icon, title, value, detail, hint, tone }: CardProps): ReactNode {
  return (
    <article className={`agenda-stat agenda-stat--${tone}`}>
      <Tooltip isWide text={hint}><h3 tabIndex={0}><Icon name={icon} />{title}</h3></Tooltip>
      <p className="agenda-stat-value">{value}</p>
      <p className="agenda-stat-detail">{detail}</p>
    </article>
  );
}

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

type AgendaSummaryProps = { readonly timeline: ReservationTimeline | undefined; readonly overview: AgendaOverview | undefined };

// Four numbers above the grid: how full the visible period is, what moves in the next days, holds waiting and special days.
export function AgendaSummary({ timeline, overview }: AgendaSummaryProps): ReactNode {
  const occupancy = periodOccupancy(timeline?.occupancy ?? []);
  const markers = timeline?.markers ?? [];
  const holidays = countDaysOfKinds({ markers, kinds: ['holiday', 'local-holiday'] });
  const busy = countDaysOfKinds({ markers, kinds: ['full', 'high-demand', 'long-weekend'] });
  const counts = overview?.counts;
  const nextHold = overview?.holds[0];
  return (
    <section className="agenda-summary" aria-label="Resumo da agenda">
      <SummaryCard
        icon="activity" tone="teal" title="Ocupação do período"
        value={occupancy.rate === undefined ? '—' : `${Math.round(occupancy.rate * 100)}%`}
        detail={`${occupancy.takenNights} de ${occupancy.openNights} diárias de unidade`}
        hint="Diárias com reserva ou reserva aguardando pagamento sobre as diárias abertas do período na tela (bloqueios ficam fora da conta)."
      />
      <SummaryCard
        icon="calendar" tone="green" title="Próximos 7 dias"
        value={counts ? plural(counts.arrivals, 'entrada', 'entradas') : '—'}
        detail={counts ? plural(counts.departures, 'saída', 'saídas') : 'Carregando…'}
        hint="Reservas e reservas aguardando pagamento que chegam ou saem de hoje até daqui a 6 dias."
      />
      <SummaryCard
        icon="clock" tone="amber" title="Aguardando pagamento"
        value={counts ? plural(counts.holds, 'reserva', 'reservas') : '—'}
        detail={nextHold ? `A próxima ${describeHoldDeadline({ holdExpiresAt: nextHold.holdExpiresAt, now: Date.now() }).text}` : 'Nenhum prazo correndo'}
        hint="Reservas seguram as datas até o prazo do pagamento; vencido o prazo, as datas voltam a ficar livres."
      />
      <SummaryCard
        icon="sparkles" tone="peach" title="Datas especiais"
        value={plural(holidays, 'feriado', 'feriados')}
        detail={plural(busy, 'dia de procura alta', 'dias de procura alta')}
        hint="No período na tela: feriados (nacionais e da cidade) e dias de feriadão, Réveillon, lotados ou com 70% ou mais das unidades ocupadas."
      />
    </section>
  );
}
