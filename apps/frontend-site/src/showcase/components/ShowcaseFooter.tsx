// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useSiteIdentity } from '../../context/SiteContext';
import { BrandImage } from '../../components/BrandImage';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { AdaAttribution } from './AdaAttribution';
import { Icon } from './Icon';

export function ShowcaseFooter({ isLanding }: { readonly isLanding: boolean }): ReactNode {
  const whatsAppUrl = useWhatsAppUrl();
  const { name, cityLabel } = useSiteIdentity();
  return (
    <footer className="site-footer landing-footer">
      <BrandImage variant="logo" className="footer-logo" alt={`Logotipo de ${name}`} loading="lazy" />
      <ul className="footer-contact">
        {cityLabel !== '' && <li><Icon name="map-pin" />{cityLabel}</li>}
        {isLanding && <li><Icon name="clock" />Check-in 14h · Check-out 11h</li>}
        {whatsAppUrl !== undefined && <li><a href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="message" />WhatsApp</a></li>}
        <li><Link to="/novidades"><Icon name="sparkles" />Novidades</Link></li>
        <li><Link to="/conta"><Icon name="user" />Minha conta</Link></li>
      </ul>
      <AdaAttribution />
    </footer>
  );
}
