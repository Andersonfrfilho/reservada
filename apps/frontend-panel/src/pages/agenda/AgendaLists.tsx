// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { AgendaOverview, AgendaOverviewEntry, TimelineMarkerRow } from '@/api/reservationTimelineApi';
import { Icon, type IconName } from '@/ui/Icon';

import { describeHoldDeadline, describePortal, describeRelativeDay, describeShortDate, describeStay, seasonRanges, specialDates } from './agendaInsights';
import { movementsOf } from './agendaMovements';
import { useMinuteClock } from './useMinuteClock';

type OpenHandler = (entry: AgendaOverviewEntry) => void;

function Panel({ icon, title, total, shown, children }: { readonly icon: IconName; readonly title: string; readonly total: number; readonly shown: number; readonly children: ReactNode }): ReactNode {
  return (
    <section className="agenda-panel" aria-label={title}>
      <header><h3><Icon name={icon} />{title}</h3><span className="agenda-panel-count">{total}</span></header>
      {children}
      {total > shown ? <p className="agenda-panel-more">Mostrando {shown} de {total}. Veja todas em Reservas.</p> : null}
    </section>
  );
}

function EntryButton({ entry, onOpen, aside, children }: { readonly entry: AgendaOverviewEntry; readonly onOpen: OpenHandler; readonly aside: ReactNode; readonly children?: ReactNode }): ReactNode {
  return (
    <li>
      <button type="button" className="agenda-entry" onClick={() => onOpen(entry)}>
        <span className="agenda-entry-main">
          <span className="agenda-entry-title"><strong className="agenda-entry-code">{entry.code}</strong><span className="agenda-entry-guest">{entry.guestName}</span></span>
          <span className="agenda-entry-meta">{entry.units.join(', ')} · {describeStay(entry)}</span>
          {children}
        </span>
        <span className="agenda-entry-aside">{aside}</span>
      </button>
    </li>
  );
}

function MovementsPanel({ overview, onOpen }: { readonly overview: AgendaOverview; readonly onOpen: OpenHandler }): ReactNode {
  const movements = movementsOf(overview);
  const shown = overview.arrivals.length + overview.departures.length;
  return (
    <Panel icon="calendar" title="Entradas e saídas · 7 dias" total={overview.counts.arrivals + overview.counts.departures} shown={shown}>
      {movements.length === 0 ? <p className="agenda-panel-empty">Ninguém chega nem sai nos próximos 7 dias.</p> : (
        <ul className="agenda-entries">
          {movements.map((movement) => (
            <EntryButton
              key={`${movement.kind}:${movement.entry.reservationId}`} entry={movement.entry} onOpen={onOpen}
              aside={(
                <span className={`agenda-pill agenda-pill--${movement.kind}`}>
                  <Icon name={movement.kind === 'arrival' ? 'arrow-right' : 'out'} />
                  {movement.kind === 'arrival' ? 'Entrada' : 'Saída'} · {describeRelativeDay({ date: movement.date, today: overview.today })}
                </span>
              )}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function HoldsPanel({ overview, onOpen }: { readonly overview: AgendaOverview; readonly onOpen: OpenHandler }): ReactNode {
  const now = useMinuteClock();
  return (
    <Panel icon="clock" title="Pré-reservas aguardando pagamento" total={overview.counts.holds} shown={overview.holds.length}>
      {overview.holds.length === 0 ? <p className="agenda-panel-empty">Nenhuma pré-reserva esperando pagamento.</p> : (
        <ul className="agenda-entries">
          {overview.holds.map((entry) => {
            const deadline = describeHoldDeadline({ holdExpiresAt: entry.holdExpiresAt, now });
            return (
              <EntryButton
                key={entry.reservationId} entry={entry} onOpen={onOpen}
                aside={<span className={`agenda-pill ${deadline.isUrgent ? 'agenda-pill--urgent' : 'agenda-pill--hold'}`}><Icon name={deadline.isUrgent ? 'alert' : 'clock'} />{deadline.text}</span>}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function PortalPanel({ overview, onOpen }: { readonly overview: AgendaOverview; readonly onOpen: OpenHandler }): ReactNode {
  return (
    <Panel icon="globe" title="Reservas de portais" total={overview.counts.portal} shown={overview.portal.length}>
      {overview.portal.length === 0 ? <p className="agenda-panel-empty">Nenhuma reserva de portal pela frente.</p> : (
        <ul className="agenda-entries">
          {overview.portal.map((entry) => (
            <EntryButton
              key={entry.reservationId} entry={entry} onOpen={onOpen}
              aside={<span className="agenda-pill agenda-pill--portal"><Icon name="globe" />{describePortal(entry.externalSource)}</span>}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SpecialDatesPanel({ markers }: { readonly markers: readonly TimelineMarkerRow[] }): ReactNode {
  const days = specialDates(markers);
  const seasons = seasonRanges(markers);
  const total = days.length + seasons.length;
  return (
    <Panel icon="sparkles" title="Feriados e datas de procura alta" total={total} shown={total}>
      {total === 0 ? <p className="agenda-panel-empty">Nenhuma data especial no período na tela.</p> : (
        <ul className="agenda-dates">
          {seasons.map((season) => (
            <li key={`${season.label}:${season.start}`}>
              <span className="agenda-date-day">{season.start === season.end ? describeShortDate(season.start) : `${describeShortDate(season.start)} a ${describeShortDate(season.end)}`}</span>
              <span className="agenda-date-tags"><span className="agenda-tag agenda-tag--season">{season.label}</span></span>
            </li>
          ))}
          {days.map((day) => (
            <li key={day.date}>
              <span className="agenda-date-day">{describeShortDate(day.date)}</span>
              <span className="agenda-date-tags">
                {day.markers.map((marker) => <span key={`${marker.kind}:${marker.label}`} className={`agenda-tag agenda-tag--${marker.kind}`}>{marker.label}</span>)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

type AgendaListsProps = { readonly overview: AgendaOverview | undefined; readonly markers: readonly TimelineMarkerRow[]; readonly onOpen: OpenHandler };

// The lists under the grid: what needs the team now (movements, holds, portals) and why some days are special.
export function AgendaLists({ overview, markers, onOpen }: AgendaListsProps): ReactNode {
  return (
    <div className="agenda-lists">
      {overview ? <MovementsPanel overview={overview} onOpen={onOpen} /> : null}
      {overview ? <HoldsPanel overview={overview} onOpen={onOpen} /> : null}
      <SpecialDatesPanel markers={markers} />
      {overview ? <PortalPanel overview={overview} onOpen={onOpen} /> : null}
    </div>
  );
}
