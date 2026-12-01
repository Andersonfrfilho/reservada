// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { useSite } from '../context/SiteContext';
import { useCookieConsent } from '../hooks/useCookieConsent';
import { captureAttribution } from '../lib/attribution';
import { isAnnouncementDismissed } from '../lib/announcementDismissal';
import { loadTrackers, trackPageView } from '../lib/tracking';
import { isTrackingAllowed } from '../lib/trackingConsent';
import { AnnouncementModal } from './AnnouncementModal';
import { CookieBanner } from './CookieBanner';

// Cookie banner, Pixel/Google tags (only after consent) and the opening announcement, shared by every page.
export function SiteOverlays(): ReactNode {
  const state = useSite();
  const { consent, decide } = useCookieConsent();
  const [isAnnouncementClosed, setIsAnnouncementClosed] = useState(false);
  const site = state.status === 'ready' ? state.site : undefined;

  const { pathname } = useLocation();

  useEffect(() => {
    captureAttribution({ search: window.location.search, pathname: window.location.pathname });
  }, []);

  useEffect(() => {
    if (isTrackingAllowed(consent) && site !== undefined) {
      loadTrackers({ metaPixelId: site.metaPixelId, googleTagId: site.googleTagId, googleTagManagerId: site.googleTagManagerId ?? null, googleAdsId: site.googleAdsId ?? null, googleAdsConversionLabels: site.googleAdsConversionLabels ?? {} });
    }
  }, [consent, site]);

  // The site never reloads between pages, so each route is reported by hand (path only, after the tag is loaded).
  useEffect(() => {
    if (isTrackingAllowed(consent) && site !== undefined) trackPageView(pathname);
  }, [consent, site, pathname]);

  const announcement = site?.announcement ?? null;
  const shouldShowAnnouncement = announcement !== null && !isAnnouncementClosed && !isAnnouncementDismissed(announcement);
  const hasTrackers = Boolean(site?.metaPixelId) || Boolean(site?.googleTagId) || Boolean(site?.googleTagManagerId) || Boolean(site?.googleAdsId);

  return (
    <div className="site-shell">
      {consent === 'unset' && <CookieBanner hasTrackers={hasTrackers} onDecide={decide} />}
      {shouldShowAnnouncement && <AnnouncementModal announcement={announcement} onClose={() => setIsAnnouncementClosed(true)} />}
    </div>
  );
}
