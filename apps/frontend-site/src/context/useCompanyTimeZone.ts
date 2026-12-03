// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSite } from './SiteContext';

// The product's own zone while the site loads or on an older payload; the company's zone once known.
export const DEFAULT_COMPANY_TIME_ZONE = 'America/Sao_Paulo';

export function useCompanyTimeZone(): string {
  const state = useSite();
  return (state.status === 'ready' ? state.site.timeZone : undefined) ?? DEFAULT_COMPANY_TIME_ZONE;
}
