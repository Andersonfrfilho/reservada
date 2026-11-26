// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSiteBrand, type BrandVariant } from '../context/SiteContext';

type BrandImageProps = {
  readonly variant: BrandVariant;
  readonly alt: string;
  readonly className?: string;
  readonly loading?: 'lazy';
};

// The only place the site draws the company's logo: tenant image or product default, never altered by the environment.
export function BrandImage({ variant, alt, className, loading }: BrandImageProps): ReactNode {
  const { urlOf } = useSiteBrand();
  return <img className={className} src={urlOf(variant)} alt={alt} loading={loading} />;
}
