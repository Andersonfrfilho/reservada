// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { AmbientSoundToggle } from "../../ambient/AmbientSoundToggle";
import { LoginAwareChat } from "../../chat/LoginAwareChat";
import { CampaignProvider } from "../../campaign/CampaignContext";
import { CampaignStrip } from "../../campaign/CampaignStrip";
import { SiteOverlays } from "../../components/SiteOverlays";
import { t } from "../../i18n/messages";
import { watchOpenModals } from "../../lib/modalOpenFlag";
import { BookingProvider } from "../BookingContext";
import { useRevealOnScroll } from "../hooks/useRevealOnScroll";
import { useScrollToHash } from "../hooks/useScrollToHash";
import { useShowcase } from "../ShowcaseContext";
import { ShowcaseFooter } from "./ShowcaseFooter";
import { ShowcaseNav } from "./ShowcaseNav";
import { WhatsAppFab } from "./WhatsAppFab";

// Shell of every page, as in the prototype: sticky nav, page, footer (contact, social and share links, Ada attribution), WhatsApp button.
export function ShowcaseLayout(): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = useLocation().pathname;
  const isLanding = pathname === "/";
  useRevealOnScroll(rootRef);
  useEffect(() => watchOpenModals(), []);
  useScrollToHash(useShowcase().status !== "loading");
  return (
    <CampaignProvider>
      <BookingProvider>
      <a className="skip-link" href="#conteudo">
        {t("showcase.layout.skipToContent")}
      </a>
      <div className="site-frame">
        <div className="showcase js-motion site-frame-body" ref={rootRef}>
          <CampaignStrip />
          <ShowcaseNav isLanding={isLanding} />
          <div id="conteudo">
            {/* Só a página troca (fade + subida leve); menu, faixa e rodapé ficam fixos. Ver docs/ui-no-flicker.md. */}
            <div className="page-enter" key={pathname}>
              <Outlet />
            </div>
          </div>
        </div>
        <div className="showcase">
          <ShowcaseFooter isLanding={isLanding} />
          <WhatsAppFab />
          <LoginAwareChat />
          <AmbientSoundToggle />
        </div>
      </div>
      <SiteOverlays />
      </BookingProvider>
    </CampaignProvider>
  );
}
