// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { useSiteName, useSitePresentation } from '../../context/SiteContext';
import { BrandImage } from '../../components/BrandImage';
import { ColorModeToggle } from '../../components/ColorModeToggle';
import { useGuest } from '../../context/GuestContext';
import { LanguageSwitcher } from '../../i18n/LanguageSwitcher';
import { t } from '../../i18n/messages';
import { useHasNews, useNewsLabel } from '../../news/useNewsLabel';
import { useActiveSectionId } from '../hooks/useActiveSectionId';
import { useIsScrolled } from '../hooks/useIsScrolled';
import { useScrollLock } from '../hooks/useScrollLock';
import { Icon } from './Icon';

const SECTIONS = [
  { hash: '#hospedagem', icon: 'bed', labelKey: 'showcase.nav.lodging' },
  { hash: '#eventos', icon: 'glasses-toast', labelKey: 'showcase.nav.events' },
  { hash: '#restaurante', icon: 'utensils', labelKey: 'showcase.nav.restaurant' },
] as const;

type NavLink = { readonly key: string; readonly to: { readonly pathname: string; readonly hash?: string }; readonly icon: string; readonly label: string; readonly sectionId?: string };

// Same order everywhere (header, phone strip, sheet): stay, events, segments, restaurant, our story, news; on the other pages the links go back to the landing sections.

export function ShowcaseNav({ isLanding }: { readonly isLanding: boolean }): ReactNode {
  const isScrolled = useIsScrolled();
  const siteName = useSiteName();
  const presentation = useSitePresentation();
  const { pathname } = useLocation();
  const { guest } = useGuest();
  const guestInitial = guest === undefined ? undefined : Array.from(guest.name.trim())[0]?.toLocaleUpperCase();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const newsLabel = useNewsLabel();
  const hasNews = useHasNews();
  const segmentLinks = (presentation.segments ?? []).map((segment): NavLink => ({ key: `segment:${segment.id}`, to: { pathname: `/${segment.slug}` }, icon: 'sparkles', label: segment.title }));
  const [stayLink, eventsLink, ...otherLinks] = SECTIONS.map((section): NavLink => ({ key: section.hash, to: { pathname: '/', hash: section.hash }, icon: section.icon, label: t(section.labelKey), sectionId: section.hash.slice(1) }));
  const links: NavLink[] = [
    ...(stayLink === undefined ? [] : [stayLink]),
    ...(eventsLink === undefined ? [] : [eventsLink]),
    ...segmentLinks,
    ...otherLinks,
    ...(presentation.about.isEnabled ? [{ key: 'about', to: { pathname: '/nossa-historia' }, icon: 'leaf', label: presentation.about.title }] : []),
    ...(hasNews ? [{ key: 'news', to: { pathname: '/novidades' }, icon: 'sparkles', label: newsLabel }] : []),
  ];
  const sectionIds = links.flatMap((link) => (link.sectionId === undefined ? [] : [link.sectionId]));
  const activeSectionId = useActiveSectionId(sectionIds, isLanding);
  const isActive = (link: NavLink): boolean => (link.sectionId === undefined ? pathname.startsWith(link.to.pathname) : isLanding && link.sectionId === activeSectionId);
  useScrollLock(isSheetOpen);
  const stripRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>('a.is-active');
    if (strip === null || strip === undefined || active === null || active === undefined) return;
    strip.scrollTo({ left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
  }, [activeSectionId, pathname]);
  useEffect(() => setIsSheetOpen(false), [pathname]);

  function renderLink(link: NavLink, onNavigate?: () => void): ReactNode {
    return <Link key={link.key} to={link.to} className={isActive(link) ? 'is-active' : undefined} aria-current={isActive(link) ? 'true' : undefined} onClick={onNavigate}><Icon name={link.icon} />{link.label}</Link>;
  }

  return (
    <>
      <header className={isScrolled ? 'site-nav is-scrolled' : 'site-nav'}>
        <Link className="logo" to={isLanding ? { hash: '#topo' } : '/'} aria-label={t('showcase.nav.homeLabel', { siteName })}>
          <BrandImage variant="mark" className="logo-mark" alt="" />
          <span>{siteName}</span>
        </Link>
        <nav aria-label={t('showcase.nav.sections')}>{links.map((link) => renderLink(link))}</nav>
        <LanguageSwitcher id="nav-language" />
        <ColorModeToggle />
        {guestInitial === undefined
          ? <Link className="icon-button account-link" to="/conta" aria-label={t('showcase.nav.account')} title={t('showcase.nav.account')}><Icon name="user" /></Link>
          : <Link className="icon-button account-link is-signed-in" to="/conta" aria-label={t('showcase.nav.accountSignedIn', { name: guest?.name ?? '' })} title={t('showcase.nav.accountSignedIn', { name: guest?.name ?? '' })}><span aria-hidden="true">{guestInitial}</span></Link>}
        {isLanding && (
          <Link className="btn btn-primary" to={{ hash: '#disponibilidade' }}><Icon name="calendar" /><span>{t('showcase.nav.book')}</span></Link>
        )}
        <button type="button" className="icon-button nav-menu-button" aria-label={t('showcase.nav.openMenu')} aria-expanded={isSheetOpen} aria-controls="nav-sheet" onClick={() => setIsSheetOpen(true)}>
          <span className="nav-burger" aria-hidden="true" />
        </button>
        <nav className="nav-strip" aria-label={t('showcase.nav.shortcuts')} ref={stripRef}>{links.map((link) => renderLink(link))}</nav>
      </header>
      {isSheetOpen && (
        <div className="nav-sheet" id="nav-sheet" role="dialog" aria-modal="true" aria-label={t('showcase.nav.menu')}>
          <button type="button" className="icon-button nav-sheet-close" aria-label={t('showcase.nav.closeMenu')} onClick={() => setIsSheetOpen(false)}><Icon name="x" /></button>
          <nav aria-label={t('showcase.nav.menu')}>{links.map((link) => renderLink(link, () => setIsSheetOpen(false)))}</nav>
          <div className="nav-sheet-preferences"><LanguageSwitcher id="sheet-language" /><ColorModeToggle /></div>
        </div>
      )}
    </>
  );
}
