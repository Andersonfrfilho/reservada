// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from 'react';

import { PhotoPlaceholder } from './PhotoPlaceholder';

type PhotoImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { readonly src: string | undefined; readonly fallbackIcon?: string };

// A product photo that falls back to the placeholder when there is no URL or the image fails to load.
export function PhotoImage({ src, fallbackIcon, alt, ...imageProps }: PhotoImageProps): ReactNode {
  const [hasFailed, setHasFailed] = useState(false);
  useEffect(() => setHasFailed(false), [src]);
  if (src === undefined || src === '' || hasFailed) return <PhotoPlaceholder {...(fallbackIcon === undefined ? {} : { icon: fallbackIcon })} />;
  return <img {...imageProps} src={src} alt={alt} onError={() => setHasFailed(true)} />;
}
