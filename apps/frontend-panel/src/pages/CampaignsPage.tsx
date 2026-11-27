// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { getCampaign } from '@/api/campaignsApi';
import { useResource } from '@/hooks/useResource';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import '@/styles/settings.css';

import { CampaignForm } from './campaigns/CampaignForm';
import { CampaignLeadsList } from './campaigns/CampaignLeadsList';

export function CampaignsPage(): ReactNode {
  const resource = useResource(getCampaign, []);
  const [savedCount, setSavedCount] = useState(0);
  return (
    <>
      <PageHeader title="Campanhas" subtitle="O cupom de desconto do site: quem pediu e o código que vale na reserva." />
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error && !resource.data ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data ? (
        <>
          <CampaignForm campaign={resource.data} onSaved={(campaign) => { resource.setData(campaign); setSavedCount((count) => count + 1); }} />
          <CampaignLeadsList refreshKey={savedCount} />
        </>
      ) : null}
    </>
  );
}
