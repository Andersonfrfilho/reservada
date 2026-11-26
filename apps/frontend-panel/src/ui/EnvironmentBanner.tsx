// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useTenantBrand } from '@/brand/TenantBrandContext';

const BANNER_TEXT_BY_ENVIRONMENT: Readonly<Record<string, string>> = {
  staging: 'Ambiente de homologação — dados de teste',
  development: 'Ambiente de desenvolvimento',
};

// Shown on every deploy that is not production, so nobody mistakes test data for the real thing.
export function EnvironmentBanner(): ReactNode {
  const { environment } = useTenantBrand();
  const text = BANNER_TEXT_BY_ENVIRONMENT[environment];
  if (!text) return null;
  return <div className="environment-banner" role="status" data-testid="environment-banner">{text}</div>;
}
