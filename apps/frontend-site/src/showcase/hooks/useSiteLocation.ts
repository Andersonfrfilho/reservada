// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSite } from '../../context/SiteContext';
import type { SiteLocation } from '../../api/types';

// The point the owner set in the panel; undefined until it is configured, and the "Como chegar" blocks stay hidden.
export function useSiteLocation(): SiteLocation | undefined {
  const state = useSite();
  if (state.status !== 'ready') return undefined;
  return state.site.location ?? undefined;
}
