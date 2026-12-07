// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import type { GuestMe } from '../../api/types';
import { resolveTenantSlug } from '../../lib/tenant';
import { t } from '../../i18n/messages';
import { Icon } from '../../showcase/components/Icon';

// The photo is private: the browser asks for it with the guest's session cookie, so the address alone opens nothing.
export function guestPhotoUrl(params: { readonly slug: string; readonly version: string }): string {
  return `/v1/public/${params.slug}/guests/me/photo?v=${encodeURIComponent(params.version)}`;
}

export function GuestAvatar({ guest, className }: { readonly guest: GuestMe; readonly className: string }): ReactNode {
  const [slug, setSlug] = useState<string | undefined>(undefined);
  const [failedVersion, setFailedVersion] = useState<string | undefined>(undefined);
  const version = guest.photoVersion ?? undefined;
  useEffect(() => {
    if (version === undefined) return;
    let isCurrent = true;
    resolveTenantSlug().then((resolved) => { if (isCurrent) setSlug(resolved); }).catch(() => undefined);
    return () => { isCurrent = false; };
  }, [version]);
  const hasPhoto = version !== undefined && slug !== undefined && failedVersion !== version;
  return (
    <span className={hasPhoto ? `${className} has-photo` : className} aria-hidden={hasPhoto ? undefined : 'true'}>
      {hasPhoto
        ? <img src={guestPhotoUrl({ slug, version })} alt={t('account.profilePhoto.alt')} onError={() => setFailedVersion(version)} />
        : <Icon name="user" />}
    </span>
  );
}
