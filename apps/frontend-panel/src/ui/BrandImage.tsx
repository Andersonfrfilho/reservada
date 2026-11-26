// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useTenantBrand, type BrandVariant } from '@/brand/TenantBrandContext';

type BrandImageProps = { variant: BrandVariant; alt: string; className?: string; height?: number };

// The only place the panel draws the company's logo: tenant image or product default, never altered by the environment.
export function BrandImage({ variant, alt, className, height }: BrandImageProps): ReactNode {
  const { urlOf } = useTenantBrand();
  return <img className={className} src={urlOf(variant)} alt={alt} height={height} />;
}
