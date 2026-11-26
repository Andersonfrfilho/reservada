// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useTenantBrand, type BrandVariant } from '@/brand/TenantBrandContext';

type BrandImageProps = { variant: BrandVariant; alt: string; className?: string; height?: number };

// The only place the panel draws the company's logo: tenant image or product default, with the 🚧 laid over it outside production.
export function BrandImage({ variant, alt, className, height }: BrandImageProps): ReactNode {
  const { urlOf, isStaging } = useTenantBrand();
  const image = <img className={className} src={urlOf(variant)} alt={alt} height={height} />;
  if (!isStaging) return image;
  return (
    <span className="brand-image">
      {image}
      <svg className="brand-staging-badge" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-testid="staging-badge">
        <text x="12" y="12" fontSize="20" textAnchor="middle" dominantBaseline="central">🚧</text>
      </svg>
    </span>
  );
}
