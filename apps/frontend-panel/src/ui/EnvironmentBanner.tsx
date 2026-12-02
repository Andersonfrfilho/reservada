// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useTenantBrand } from '@/brand/TenantBrandContext';

const BANNER_TEXT = '🚧 Ambiente de homologação — dados de teste';

// Shown on every deploy that is not production, so nobody mistakes test data for the real thing.
export function EnvironmentBanner(): ReactNode {
  const { environment } = useTenantBrand();
  const text = environment === 'production' ? undefined : BANNER_TEXT;
  if (!text) return null;
  return <div className="environment-banner" role="status" data-testid="environment-banner">{text}</div>;
}
