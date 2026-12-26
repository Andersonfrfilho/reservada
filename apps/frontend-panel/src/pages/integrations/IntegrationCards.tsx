// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { ChannelIntegration, PaymentIntegration } from '@/api/integrationsApi';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';

const ENVIRONMENT_PILL = { sandbox: { tone: 'amber', label: 'Teste' }, production: { tone: 'teal', label: 'Produção' } } as const;

function Times({ rows }: { readonly rows: readonly { readonly label: string; readonly value: string }[] }): ReactNode {
  return (
    <dl className="integration-times">
      {rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
  );
}

export function PaymentIntegrationCard({ payment }: { readonly payment: PaymentIntegration }): ReactNode {
  const environment = payment.isConnected ? ENVIRONMENT_PILL[payment.environment] : undefined;
  return (
    <section className="card integration-card" aria-labelledby="integration-payment">
      <div className="integration-head">
        <h3 id="integration-payment">Pagamento (Stripe)</h3>
        <div className="integration-pills">
          <Chip tone={payment.isConnected ? 'green' : 'gray'}><Icon name={payment.isConnected ? 'check' : 'close'} />{payment.isConnected ? 'Conectado' : 'Não conectado'}</Chip>
          {environment ? <Chip tone={environment.tone}>{environment.label}</Chip> : null}
        </div>
      </div>
      {payment.isConnected ? (
        <>
          <Times rows={[
            { label: 'Último aviso de pagamento recebido', value: payment.lastWebhookAt ? formatDateTime(payment.lastWebhookAt) : 'ainda não recebeu' },
            { label: 'Último teste da chave', value: payment.lastTestedAt ? formatDateTime(payment.lastTestedAt) : 'nunca testada' },
          ]} />
          {!payment.hasWebhookToken ? <p className="integration-error" role="alert">Falta o segredo do webhook: sem ele a Stripe não consegue avisar os pagamentos.</p> : null}
          {payment.errorMessage ? <p className="integration-error" role="alert">{payment.errorMessage}</p> : null}
        </>
      ) : <p className="muted">A conta da Stripe ainda não foi conectada: Pix, cartão e boleto ficam desligados.</p>}
      <Link className="btn btn-secondary btn-small integration-link" to="/empresa#pagamento"><Icon name="plug" />Configurar</Link>
    </section>
  );
}

export function ChannelIntegrationCard({ channels }: { readonly channels: ChannelIntegration }): ReactNode {
  const connections = channels.isConnected ? channels.connections : [];
  const isBroken = connections.some((connection) => connection.status === 'error');
  return (
    <section className="card integration-card" aria-labelledby="integration-channels">
      <div className="integration-head">
        <h3 id="integration-channels">Portais (Beds24)</h3>
        <div className="integration-pills">
          <Chip tone={!channels.isConnected ? 'gray' : isBroken ? 'red' : 'green'}><Icon name={channels.isConnected && !isBroken ? 'check' : 'close'} />{!channels.isConnected ? 'Não conectado' : isBroken ? 'Precisa de atenção' : 'Conectado'}</Chip>
          {connections.length === 1 ? <Chip tone="teal">Propriedade {connections[0]?.propertyId}</Chip> : connections.length > 1 ? <Chip tone="teal">{connections.length} propriedades</Chip> : null}
        </div>
      </div>
      {connections.map((connection) => (
        <div key={connection.id} className="integration-property">
          {connections.length > 1 ? <div className="integration-pills"><strong>Propriedade {connection.propertyId}</strong>{connection.status === 'error' ? <Chip tone="red">Precisa de atenção</Chip> : null}</div> : null}
          <Times rows={[
            { label: 'Último envio de datas e preços', value: connection.lastPushAt ? formatDateTime(connection.lastPushAt) : 'ainda não enviou' },
            { label: 'Última leitura de reservas', value: connection.lastPullAt ? formatDateTime(connection.lastPullAt) : 'ainda não leu' },
          ]} />
          {connection.lastError ? <p className={connection.status === 'error' ? 'integration-error' : 'muted'} role="alert">{connection.lastError}{connection.lastErrorAt ? ` (${formatDateTime(connection.lastErrorAt)})` : ''}</p> : null}
        </div>
      ))}
      {channels.isConnected ? null : <p className="muted">A conta da Beds24 ainda não foi conectada: nenhum produto está sendo vendido nos portais.</p>}
      <Link className="btn btn-secondary btn-small integration-link" to="/empresa#portais"><Icon name="plug" />Configurar</Link>
    </section>
  );
}
