// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PublicHubLink } from '@adatechnology/link-hub-contracts';
import { LinkHubHeader, LinkHubPage, linkHubPublicLabelsFor, type RenderLinkParams } from '@adatechnology/link-hub-ui';
import '@adatechnology/link-hub-ui/styles.css';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { BrandImage } from '../components/BrandImage';
import { ColorModeToggle } from '../components/ColorModeToggle';
import { useSiteIdentity } from '../context/SiteContext';
import { AdaAttribution } from '../showcase/components/AdaAttribution';
import '../styles/links.css';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { LanguageSwitcher } from '../i18n/LanguageSwitcher';
import { t } from '../i18n/messages';
import { linksPublicApi } from './linksApi';
import { resolveLinksLocale } from './linksLocale';

type LinksState = { readonly status: 'loading' } | { readonly status: 'ready'; readonly links: PublicHubLink[] } | { readonly status: 'error' };

function renderSiteLink({ href, className, onClick, children }: RenderLinkParams): ReactNode {
  return <Link to={href} className={className} onClick={onClick}>{children}</Link>;
}

// Bio links page (Instagram "link in bio"): the company's logo, name and tagline over the buttons kept in the panel.
export function LinksPage(): ReactNode {
  const { name, tagline } = useSiteIdentity();
  const { search } = useLocation();
  const locale = resolveLinksLocale({ search, pageLocale: CURRENT_LOCALE });
  const [state, setState] = useState<LinksState>({ status: 'loading' });

  useEffect(() => {
    document.title = t('links.documentTitle', { siteName: name });
  }, [name]);

  useEffect(() => {
    let isCurrent = true;
    linksPublicApi.listPublicLinks(locale)
      .then((links) => isCurrent && setState({ status: 'ready', links }))
      .catch(() => isCurrent && setState({ status: 'error' }));
    return () => {
      isCurrent = false;
    };
  }, [locale]);

  const header = <LinkHubHeader logo={<BrandImage variant="mark" alt={name} />} name={name} {...(tagline ? { tagline } : {})} actions={<><LanguageSwitcher id="links-language" /><ColorModeToggle /></>} />;
  const footer = <footer className="links-footer"><AdaAttribution /></footer>;

  return (
    <div className="showcase links-page">
      {state.status === 'ready' ? (
        <LinkHubPage links={state.links} header={header} footer={footer} labels={linkHubPublicLabelsFor(locale)} renderLink={renderSiteLink} onLinkClick={(link) => linksPublicApi.recordClick(link.id)} />
      ) : (
        <LinkHubPage links={[]} header={header} footer={footer} labels={{ ...linkHubPublicLabelsFor(locale), empty: state.status === 'error' ? t('links.loadError') : '' }} />
      )}
    </div>
  );
}
