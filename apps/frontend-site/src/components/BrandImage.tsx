// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';

import { useSite, useSiteBrand, type BrandVariant } from '../context/SiteContext';
import { getIsDarkScheme, subscribeToScheme } from '../lib/applyTheme';
import '../styles/brand-themed.css';

// Where the logo sits decides its theme color: on the page (ink), over the hero photo, or on the footer band.
export type BrandTone = 'ink' | 'photo' | 'footer';

type BrandImageProps = {
  readonly variant: BrandVariant;
  readonly alt: string;
  readonly className?: string;
  readonly loading?: 'lazy';
  readonly tone?: BrandTone;
};

function maskStyle(url: string): CSSProperties {
  const image = `url("${url.replace(/["\\]/g, '')}")`;
  return { maskImage: image, WebkitMaskImage: image };
}

// The only place the site draws the company's logo: tenant image or product default, never altered by the environment.
export function BrandImage({ variant, alt, className, loading, tone = 'ink' }: BrandImageProps): ReactNode {
  const { urlOf } = useSiteBrand();
  const state = useSite();
  const isDark = useSyncExternalStore(subscribeToScheme, getIsDarkScheme);
  const isFollowingTheme = state.status === 'ready' && state.site.theme?.isLogoFollowingTheme === true;
  if (isFollowingTheme) {
    // The logo is only a shape: it is drawn through a mask in the theme color, and the hidden image keeps the size the layout expects.
    const url = urlOf(variant);
    const isDecorative = alt === '';
    return (
      <span className={`brand-themed brand-tone-${tone}${className ? ` ${className}` : ''}`} style={maskStyle(url)} role={isDecorative ? undefined : 'img'} aria-label={isDecorative ? undefined : alt} aria-hidden={isDecorative ? true : undefined}>
        <img className="brand-themed-source" src={url} alt="" loading={loading} />
      </span>
    );
  }
  // A dark page takes the company's light version of the logo (it falls back to the logo itself when none was uploaded).
  const shownVariant = isDark && variant === 'logo' ? 'light' : variant;
  return <img className={className} src={urlOf(shownVariant)} alt={alt} loading={loading} />;
}
