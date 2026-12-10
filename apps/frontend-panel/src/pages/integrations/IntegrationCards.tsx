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
  const isBroken = channels.isConnected && channels.status === 'error';
  return (
    <section className="card integration-card" aria-labelledby="integration-channels">
      <div className="integration-head">
        <h3 id="integration-channels">Portais (Beds24)</h3>
        <div className="integration-pills">
          <Chip tone={!channels.isConnected ? 'gray' : isBroken ? 'red' : 'green'}><Icon name={channels.isConnected && !isBroken ? 'check' : 'close'} />{!channels.isConnected ? 'Não conectado' : isBroken ? 'Precisa de atenção' : 'Conectado'}</Chip>
          {channels.isConnected ? <Chip tone="teal">Propriedade {channels.propertyId}</Chip> : null}
        </div>
      </div>
      {channels.isConnected ? (
        <>
          <Times rows={[
            { label: 'Último envio de datas e preços', value: channels.lastPushAt ? formatDateTime(channels.lastPushAt) : 'ainda não enviou' },
            { label: 'Última leitura de reservas', value: channels.lastPullAt ? formatDateTime(channels.lastPullAt) : 'ainda não leu' },
          ]} />
          {channels.lastError ? <p className={isBroken ? 'integration-error' : 'muted'} role="alert">{channels.lastError}{channels.lastErrorAt ? ` (${formatDateTime(channels.lastErrorAt)})` : ''}</p> : null}
        </>
      ) : <p className="muted">A conta da Beds24 ainda não foi conectada: nenhum produto está sendo vendido nos portais.</p>}
      <Link className="btn btn-secondary btn-small integration-link" to="/empresa#portais"><Icon name="plug" />Configurar</Link>
    </section>
  );
}
