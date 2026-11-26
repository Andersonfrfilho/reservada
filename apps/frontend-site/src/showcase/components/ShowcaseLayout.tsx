// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

import { ShareButtons } from '../../components/ShareButtons';
import { SiteOverlays } from '../../components/SiteOverlays';
import { SocialLinks } from '../../components/SocialLinks';
import { useSite } from '../../context/SiteContext';
import { BookingProvider } from '../BookingContext';
import { useRevealOnScroll } from '../hooks/useRevealOnScroll';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { useShowcase } from '../ShowcaseContext';
import { ShowcaseFooter } from './ShowcaseFooter';
import { ShowcaseNav } from './ShowcaseNav';
import { WhatsAppFab } from './WhatsAppFab';

// Shell of every page, as in the prototype: sticky nav, page, social band, footer with the Ada attribution, WhatsApp button.
export function ShowcaseLayout(): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const state = useSite();
  const isLanding = useLocation().pathname === '/';
  useRevealOnScroll(rootRef);
  useScrollToHash(useShowcase().status !== 'loading');
  return (
    <BookingProvider>
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <div className="showcase js-motion" ref={rootRef}>
        <ShowcaseNav isLanding={isLanding} />
        <div id="conteudo">
          <Outlet />
        </div>
      </div>
      <div className="site-shell">
        <section className="social-band" aria-label="Redes e compartilhamento">
          {state.status === 'ready' && <SocialLinks links={state.site.socialLinks} />}
          <ShareButtons />
        </section>
      </div>
      <div className="showcase">
        <ShowcaseFooter isLanding={isLanding} />
        <WhatsAppFab />
      </div>
      <SiteOverlays />
    </BookingProvider>
  );
}
