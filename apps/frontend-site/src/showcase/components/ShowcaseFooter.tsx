// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link, useMatch } from 'react-router-dom';

import { useSite, useSiteIdentity, useSitePresentation } from '../../context/SiteContext';
import { BrandImage } from '../../components/BrandImage';
import { ColorModeToggle } from '../../components/ColorModeToggle';
import { LanguageSwitcher } from '../../i18n/LanguageSwitcher';
import { t } from '../../i18n/messages';
import { PaymentMethods } from '../../components/PaymentMethods';
import { SocialLinks } from '../../components/SocialLinks';
import { useHasNews, useNewsLabel } from '../../news/useNewsLabel';
import { LegalLinks } from '../../legal/LegalLinks';
import { AdaAttribution } from './AdaAttribution';
import { Icon } from './Icon';

export function ShowcaseFooter({ isLanding }: { readonly isLanding: boolean }): ReactNode {
  const { name, cityLabel } = useSiteIdentity();
  const state = useSite();
  // A post page has its own share block for that post; the footer one shares the site, so it stays off there.
  const isPostPage = useMatch('/novidades/:slug') !== null;
  const presentation = useSitePresentation();
  const { checkIn, checkOut } = presentation.stay;
  const newsLabel = useNewsLabel();
  const hasNews = useHasNews();
  return (
    <footer className="site-footer landing-footer">
      <BrandImage variant="logo" tone="footer" className="footer-logo" alt={t('showcase.footer.logoAlt', { name })} loading="lazy" />
      <ul className="footer-contact">
        {cityLabel !== '' && <li><Icon name="map-pin" />{cityLabel}</li>}
        {isLanding && checkIn !== '' && checkOut !== '' && <li><Icon name="clock" />{t('showcase.footer.stayTimes', { checkIn, checkOut })}</li>}
        {(presentation.segments ?? []).map((segment) => <li key={segment.id}><Link to={`/${segment.slug}`}><Icon name="sparkles" />{segment.title}</Link></li>)}
        {presentation.about.isEnabled && <li><Link to="/nossa-historia"><Icon name="leaf" />{presentation.about.title}</Link></li>}
        {hasNews && <li><Link to="/novidades"><Icon name="sparkles" />{newsLabel}</Link></li>}
        <li><Link to="/conta"><Icon name="user" />{t('showcase.nav.account')}</Link></li>
      </ul>
      <PaymentMethods />
      {state.status === 'ready' && <SocialLinks links={state.site.socialLinks} />}
      <div className="footer-preferences"><LanguageSwitcher id="footer-language" /><ColorModeToggle /></div>
      <LegalLinks />
      <AdaAttribution />
    </footer>
  );
}
