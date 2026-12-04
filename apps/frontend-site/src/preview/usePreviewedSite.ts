// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createPreviewGuest } from '@adatechnology/site-preview-ui/guest';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { SiteData } from '../api/types';
import { fetchSiteConfig } from '../lib/tenant';
import { isPreviewMode } from './previewMode';
import { parsePreviewOverrides, type PreviewOverrides } from './previewMessage';
import './preview.css';

const FIELD_OF_KEY: Record<string, string> = { cityLabel: 'place', regionLabel: 'place' };

// Outside the panel's iframe (?preview=1 and framed by the site's own origin or the panel's) this does nothing: no listener, no override, nothing persisted.
// Scrolling to and highlighting the section being edited, and keeping the scroll across reloads, is the guest's job (data-preview-field on each section).
export function usePreviewedSite(site: SiteData | undefined, reload: () => void): SiteData | undefined {
  const [overrides, setOverrides] = useState<PreviewOverrides | undefined>(undefined);
  const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
  const isActive = useMemo(isPreviewMode, []);
  const reloadRef = useRef(reload);
  const focusKeyRef = useRef<string | undefined>(undefined);
  reloadRef.current = reload;
  focusKeyRef.current = focusKey;

  useEffect(() => {
    if (!isActive) return undefined;
    let isMounted = true;
    let stopGuest: (() => void) | undefined;
    // The panel lives on its own host (site-config.panelOrigin); only it and the site's own origin may drive the preview.
    void fetchSiteConfig().catch(() => undefined).then((config) => {
      if (!isMounted) return;
      const hostOrigins = [window.location.origin, ...(config?.panelOrigin ? [config.panelOrigin] : [])];
      stopGuest = startGuest(hostOrigins);
    });
    return () => {
      isMounted = false;
      stopGuest?.();
    };
  }, [isActive]);

  function startGuest(hostOrigins: readonly string[]): () => void {
    let previous: Record<string, string> = {};
    const guest = createPreviewGuest({
      hostOrigins,
      onState: (payload) => {
        const parsed = parsePreviewOverrides(payload);
        if (parsed === undefined) return;
        const serialized = Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, JSON.stringify(value)]));
        const changedKey = Object.keys(serialized).find((key) => key in previous && previous[key] !== serialized[key]);
        previous = serialized;
        setOverrides(parsed);
        if (changedKey === undefined) return;
        // Only what the owner is typing in pulses; a field that changed because of a save or a reload must not move the page.
        const field = FIELD_OF_KEY[changedKey] ?? changedKey;
        if (field === focusKeyRef.current) window.requestAnimationFrame(() => guest.flash(field));
      },
      onRefresh: () => reloadRef.current(),
      onFocusChange: setFocusKey,
    });
    guest.start();
    return () => guest.stop();
  }

  return useMemo(() => {
    if (!isActive || site === undefined || overrides === undefined) return site;
    // The announcement is a full-screen modal: it only shows while one of its fields is being edited.
    const announcement = focusKey === 'announcement' && overrides.announcement !== undefined ? overrides.announcement : null;
    return { ...site, ...overrides, announcement, location: overrides.location === undefined ? site.location : overrides.location };
  }, [isActive, site, overrides, focusKey]);
}
