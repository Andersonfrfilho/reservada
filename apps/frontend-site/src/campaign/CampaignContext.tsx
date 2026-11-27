// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { publicApi } from '../api/publicApi';
import type { PublicCampaign } from '../api/types';

const CampaignContext = createContext<PublicCampaign | undefined>(undefined);

// The open campaign, fetched once; a failed or empty answer simply means there is no offer to show.
export function CampaignProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [campaign, setCampaign] = useState<PublicCampaign | undefined>(undefined);
  useEffect(() => {
    let isActive = true;
    publicApi.fetchCampaign().then((found) => { if (isActive) setCampaign(found ?? undefined); }, () => undefined);
    return () => { isActive = false; };
  }, []);
  return <CampaignContext.Provider value={campaign}>{children}</CampaignContext.Provider>;
}

export function useCampaign(): PublicCampaign | undefined {
  return useContext(CampaignContext);
}
