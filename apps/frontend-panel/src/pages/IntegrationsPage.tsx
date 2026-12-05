// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { fetchIntegrationsOverview } from '@/api/integrationsApi';
import { useResource } from '@/hooks/useResource';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import '@/styles/integrations.css';

import { ChannelIntegrationCard, PaymentIntegrationCard } from './integrations/IntegrationCards';
import { ProductPortalsTable } from './integrations/ProductPortalsTable';

export function IntegrationsPage(): ReactNode {
  const overview = useResource(fetchIntegrationsOverview, []);
  const data = overview.data;
  return (
    <>
      <PageHeader title="Integrações" subtitle="Onde o pagamento e cada produto estão ligados: Stripe, Beds24 e os portais de reserva." />
      {overview.isLoading && !data ? <LoadingState /> : null}
      {overview.error && !data ? <ErrorState message={overview.error} onRetry={overview.reload} /> : null}
      {data ? (
        <>
          <div className="integration-cards">
            <PaymentIntegrationCard payment={data.payment} />
            <ChannelIntegrationCard channels={data.channels} />
          </div>
          <section className="card integration-products" aria-labelledby="integration-products">
            <h3 id="integration-products">Produtos nos portais</h3>
            <p className="hint">O estado de cada portal vem das reservas recebidas: a Beds24 não informa em quais portais um quarto está anunciado. “Recebendo” quer dizer que chegou reserva daquele portal nos últimos 90 dias.</p>
            <ProductPortalsTable products={data.products} />
          </section>
        </>
      ) : null}
    </>
  );
}
