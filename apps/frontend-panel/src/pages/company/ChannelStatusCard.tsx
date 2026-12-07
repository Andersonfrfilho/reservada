// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ChannelConnection, ChannelPushSummary } from '@/api/channelConnectionApi';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';

import { describeMismatch, describeUnpriced } from './channelLabels';

type ConnectedChannel = Extract<ChannelConnection, { isConfigured: true }>;
type ChannelStatusCardProps = { readonly connection: ConnectedChannel; readonly packageNames: ReadonlyMap<string, string> };

function SummaryLists({ summary, packageNames }: { readonly summary: ChannelPushSummary; readonly packageNames: ReadonlyMap<string, string> }): ReactNode {
  const nameOf = (packageId: string): string => packageNames.get(packageId) ?? 'Unidade';
  return (
    <>
      {summary.priceMismatchCount > 0 ? (
        <div className="channel-notice" role="status">
          <strong>{summary.priceMismatchCount} {summary.priceMismatchCount === 1 ? 'entrada com preço diferente' : 'entradas com preço diferente'} nos portais</strong>
          <p className="muted">Os portais somam diárias; nessas entradas o total não fecha igual ao preço do pacote.</p>
          {summary.priceMismatchCount > summary.priceMismatches.length ? <p className="muted">Mostrando as {summary.priceMismatches.length} primeiras.</p> : null}
          <ul>{summary.priceMismatches.map((mismatch) => <li key={`${mismatch.packageId}-${mismatch.arrival}-${mismatch.nights}`}>{describeMismatch(mismatch, nameOf(mismatch.packageId))}</li>)}</ul>
        </div>
      ) : null}
      {summary.unpricedArrivalCount > 0 ? (
        <div className="channel-notice" role="status">
          <strong>{summary.unpricedArrivalCount} {summary.unpricedArrivalCount === 1 ? 'entrada fechada' : 'entradas fechadas'} por falta de preço</strong>
          {summary.unpricedArrivalCount > summary.unpricedArrivals.length ? <p className="muted">Mostrando as {summary.unpricedArrivals.length} primeiras.</p> : null}
          <ul>{summary.unpricedArrivals.map((entry) => <li key={`${entry.packageId}-${entry.arrival}`}>{describeUnpriced(entry.arrival, nameOf(entry.packageId))}</li>)}</ul>
        </div>
      ) : null}
    </>
  );
}

// What the team needs to trust the link: the last send and read, any failure in plain words, and the prices that do not match.
export function ChannelStatusCard({ connection, packageNames }: ChannelStatusCardProps): ReactNode {
  const isBroken = connection.status === 'error';
  return (
    <div className="channel-status">
      <div className="channel-status-chips">
        <Chip tone="teal">Beds24 · propriedade {connection.propertyId}</Chip>
        <Chip tone={isBroken ? 'red' : 'green'}><Icon name={isBroken ? 'close' : 'check'} />{isBroken ? 'Precisa de atenção' : 'Funcionando'}</Chip>
      </div>
      <dl className="channel-times">
        <div><dt>Último envio de datas e preços</dt><dd>{connection.lastPushAt ? formatDateTime(connection.lastPushAt) : 'ainda não enviou'}</dd></div>
        <div><dt>Última leitura de reservas dos portais</dt><dd>{connection.lastPullAt ? formatDateTime(connection.lastPullAt) : 'ainda não leu'}</dd></div>
      </dl>
      {connection.lastError ? <p className={isBroken ? 'channel-error' : 'muted'} role="alert">{connection.lastError}{connection.lastErrorAt ? ` (${formatDateTime(connection.lastErrorAt)})` : ''}</p> : null}
      {connection.lastPushSummary ? <SummaryLists summary={connection.lastPushSummary} packageNames={packageNames} /> : null}
    </div>
  );
}
