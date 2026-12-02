// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { publicApi } from '../api/publicApi';
import type { PublicCampaign } from '../api/types';
import { CampaignDialog } from './CampaignDialog';

type CampaignState = { readonly campaign: PublicCampaign | undefined; readonly openDialog: () => void };

const CampaignContext = createContext<CampaignState>({ campaign: undefined, openDialog: () => undefined });

// The open campaign, fetched once; a failed or empty answer simply means there is no offer to show. The campaign dialog lives here so
// the strip and the announcement badge open the same one.
export function CampaignProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [campaign, setCampaign] = useState<PublicCampaign | undefined>(undefined);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  useEffect(() => {
    let isActive = true;
    publicApi.fetchCampaign().then((found) => { if (isActive) setCampaign(found ?? undefined); }, () => undefined);
    return () => { isActive = false; };
  }, []);
  const openDialog = useCallback(() => setIsDialogOpen(true), []);
  const state = useMemo(() => ({ campaign, openDialog }), [campaign, openDialog]);
  return (
    <CampaignContext.Provider value={state}>
      {children}
      {/* The provider sits above the page's .showcase root, and the dialog styles are scoped to it. */}
      {isDialogOpen && campaign !== undefined && <div className="showcase"><CampaignDialog campaign={campaign} onClose={() => setIsDialogOpen(false)} /></div>}
    </CampaignContext.Provider>
  );
}

export function useCampaign(): PublicCampaign | undefined {
  return useContext(CampaignContext).campaign;
}

export function useCampaignDialog(): () => void {
  return useContext(CampaignContext).openDialog;
}
