// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSyncExternalStore, type ReactNode } from 'react';

import { useSiteBrand, type BrandVariant } from '../context/SiteContext';
import { getIsDarkScheme, subscribeToScheme } from '../lib/applyTheme';

type BrandImageProps = {
  readonly variant: BrandVariant;
  readonly alt: string;
  readonly className?: string;
  readonly loading?: 'lazy';
};

// The only place the site draws the company's logo: tenant image or product default, never altered by the environment.
export function BrandImage({ variant, alt, className, loading }: BrandImageProps): ReactNode {
  const { urlOf } = useSiteBrand();
  const isDark = useSyncExternalStore(subscribeToScheme, getIsDarkScheme);
  // A dark page takes the company's light version of the logo (it falls back to the logo itself when none was uploaded).
  const shownVariant = isDark && variant === 'logo' ? 'light' : variant;
  return <img className={className} src={urlOf(shownVariant)} alt={alt} loading={loading} />;
}
