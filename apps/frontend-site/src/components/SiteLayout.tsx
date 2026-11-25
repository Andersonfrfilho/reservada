// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Outlet } from 'react-router-dom';

import { useSite } from '../context/SiteContext';
import { useCookieConsent } from '../hooks/useCookieConsent';
import { isAnnouncementDismissed } from '../lib/announcementDismissal';
import { loadTrackers } from '../lib/tracking';
import { AnnouncementModal } from './AnnouncementModal';
import { CookieBanner } from './CookieBanner';
import { ShareButtons } from './ShareButtons';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SocialLinks } from './SocialLinks';

export function SiteLayout(): ReactNode {
  const state = useSite();
  const { consent, decide } = useCookieConsent();
  const [isAnnouncementClosed, setIsAnnouncementClosed] = useState(false);
  const site = state.status === 'ready' ? state.site : undefined;

  useEffect(() => {
    if (consent === 'accepted' && site !== undefined) {
      loadTrackers({ metaPixelId: site.metaPixelId, googleTagId: site.googleTagId });
    }
  }, [consent, site]);

  const announcement = site?.announcement ?? null;
  const shouldShowAnnouncement = announcement !== null && !isAnnouncementClosed && !isAnnouncementDismissed(announcement);
  const hasTrackers = Boolean(site?.metaPixelId) || Boolean(site?.googleTagId);

  return (
    <>
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo">
        <Outlet />
        <section className="social-band" aria-label="Redes e compartilhamento">
          {site !== undefined && <SocialLinks links={site.socialLinks} />}
          <ShareButtons />
        </section>
      </main>
      <SiteFooter />
      {consent === 'unset' && <CookieBanner hasTrackers={hasTrackers} onDecide={decide} />}
      {shouldShowAnnouncement && <AnnouncementModal announcement={announcement} onClose={() => setIsAnnouncementClosed(true)} />}
    </>
  );
}
