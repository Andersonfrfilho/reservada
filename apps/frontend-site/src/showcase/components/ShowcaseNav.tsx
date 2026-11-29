// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { useSiteName, useSitePresentation } from '../../context/SiteContext';
import { BrandImage } from '../../components/BrandImage';
import { ColorModeToggle } from '../../components/ColorModeToggle';
import { LanguageSwitcher } from '../../i18n/LanguageSwitcher';
import { useActiveSectionId } from '../hooks/useActiveSectionId';
import { useIsScrolled } from '../hooks/useIsScrolled';
import { useScrollLock } from '../hooks/useScrollLock';
import { Icon } from './Icon';

const SECTIONS = [
  { hash: '#hospedagem', icon: 'bed', label: 'Hospedagem' },
  { hash: '#restaurante', icon: 'utensils', label: 'Restaurante' },
  { hash: '#eventos', icon: 'party', label: 'Eventos' },
] as const;

const VALUES_SECTION = { hash: '#sustentabilidade', icon: 'leaf', label: 'Valores' } as const;

type NavLink = { readonly key: string; readonly to: { readonly pathname: string; readonly hash?: string }; readonly icon: string; readonly label: string; readonly sectionId?: string };

// the prototype header; on the other pages the links go back to the landing sections.
// On a phone only a few pills fit before scrolling: stays and events come first, the rest keep their order.
const STRIP_PRIORITY = ['#hospedagem', '#eventos', '#restaurante'];

function orderForStrip(links: readonly NavLink[]): NavLink[] {
  const rank = (link: NavLink): number => { const index = STRIP_PRIORITY.indexOf(link.key); return index === -1 ? STRIP_PRIORITY.length : index; };
  return [...links].sort((first, second) => rank(first) - rank(second));
}

export function ShowcaseNav({ isLanding }: { readonly isLanding: boolean }): ReactNode {
  const isScrolled = useIsScrolled();
  const siteName = useSiteName();
  const presentation = useSitePresentation();
  const { pathname } = useLocation();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const hasValues = presentation.values.length > 0;
  const sections = isLanding && hasValues ? [...SECTIONS, VALUES_SECTION] : SECTIONS;
  const links: NavLink[] = [
    ...sections.map((section): NavLink => ({ key: section.hash, to: { pathname: '/', hash: section.hash }, icon: section.icon, label: section.label, sectionId: section.hash.slice(1) })),
    ...(presentation.about.isEnabled ? [{ key: 'about', to: { pathname: '/nossa-historia' }, icon: 'leaf', label: presentation.about.title }] : []),
    { key: 'news', to: { pathname: '/novidades' }, icon: 'sparkles', label: 'Novidades' },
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
        <Link className="logo" to={isLanding ? { hash: '#topo' } : '/'} aria-label={`${siteName}, início`}>
          <BrandImage variant="mark" className="logo-mark" alt="" />
          <span>{siteName}</span>
        </Link>
        <nav aria-label="Seções">{links.map((link) => renderLink(link))}</nav>
        <LanguageSwitcher id="nav-language" />
        <ColorModeToggle />
        <Link className="icon-button account-link" to="/conta" aria-label="Minha conta" title="Minha conta"><Icon name="user" /></Link>
        {isLanding && (
          <Link className="btn btn-primary" to={{ hash: '#disponibilidade' }}><Icon name="calendar" /><span>Reservar</span></Link>
        )}
        <button type="button" className="icon-button nav-menu-button" aria-label="Abrir menu" aria-expanded={isSheetOpen} aria-controls="nav-sheet" onClick={() => setIsSheetOpen(true)}>
          <span className="nav-burger" aria-hidden="true" />
        </button>
        <nav className="nav-strip" aria-label="Seções (atalhos)" ref={stripRef}>{orderForStrip(links).map((link) => renderLink(link))}</nav>
      </header>
      {isSheetOpen && (
        <div className="nav-sheet" id="nav-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="icon-button nav-sheet-close" aria-label="Fechar menu" onClick={() => setIsSheetOpen(false)}><Icon name="x" /></button>
          <nav aria-label="Menu">{links.map((link) => renderLink(link, () => setIsSheetOpen(false)))}</nav>
          <LanguageSwitcher id="sheet-language" />
        </div>
      )}
    </>
  );
}
