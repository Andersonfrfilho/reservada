// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

type UserPhotoProps = { readonly name: string; readonly url?: string | null | undefined; readonly className?: string };

// The photo, or the first letter when there is none or the short-lived URL expired (a broken image never shows).
export function UserPhoto({ name, url, className = 'user-avatar' }: UserPhotoProps): ReactNode {
  const [brokenUrl, setBrokenUrl] = useState<string>();
  const isShowingPhoto = Boolean(url) && url !== brokenUrl;
  return (
    <span className={className} role="img" aria-label={`Foto de ${name}`}>
      {isShowingPhoto ? <img src={url ?? ''} alt="" onError={() => setBrokenUrl(url ?? undefined)} /> : name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
