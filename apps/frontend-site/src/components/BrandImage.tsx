// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSiteBrand, type BrandVariant } from '../context/SiteContext';

type BrandImageProps = {
  readonly variant: BrandVariant;
  readonly alt: string;
  readonly className?: string;
  readonly loading?: 'lazy';
};

// The only place the site draws the company's logo: tenant image or product default, with the 🚧 laid over it outside production.
export function BrandImage({ variant, alt, className, loading }: BrandImageProps): ReactNode {
  const { urlOf, isStaging } = useSiteBrand();
  const image = <img className={className} src={urlOf(variant)} alt={alt} loading={loading} />;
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
