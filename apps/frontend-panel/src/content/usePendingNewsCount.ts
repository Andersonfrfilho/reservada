// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { NOTIFICATION_CREATED_BROWSER_EVENT } from '@/notification/NotificationCenter';

import { contentAdminApi, NEWS_MODERATION_CHANGED_BROWSER_EVENT } from './contentApi';

type Params = { readonly isEnabled: boolean; readonly pathname: string };

// Posts waiting for moderation: refreshed on navigation, on a new bell notice and after any moderation action.
export function usePendingNewsCount({ isEnabled, pathname }: Params): number {
  const [count, setCount] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isEnabled) return undefined;
    const reload = (): void => setReloadKey((current) => current + 1);
    window.addEventListener(NOTIFICATION_CREATED_BROWSER_EVENT, reload);
    window.addEventListener(NEWS_MODERATION_CHANGED_BROWSER_EVENT, reload);
    return () => {
      window.removeEventListener(NOTIFICATION_CREATED_BROWSER_EVENT, reload);
      window.removeEventListener(NEWS_MODERATION_CHANGED_BROWSER_EVENT, reload);
    };
  }, [isEnabled]);

  useEffect(() => {
    if (!isEnabled || !contentAdminApi.countPosts) return undefined;
    let isCurrent = true;
    contentAdminApi.countPosts().then((counts) => { if (isCurrent) setCount(counts.pendingReview); }).catch(() => undefined);
    return () => { isCurrent = false; };
  }, [isEnabled, pathname, reloadKey]);

  return isEnabled ? count : 0;
}
