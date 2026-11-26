// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useSiteName } from '../../context/SiteContext';
import { BrandImage } from '../../components/BrandImage';
import { useIsScrolled } from '../hooks/useIsScrolled';
import { Icon } from './Icon';

const SECTIONS = [
  { hash: '#hospedagem', icon: 'bed', label: 'Hospedagem' },
  { hash: '#restaurante', icon: 'utensils', label: 'Restaurante' },
  { hash: '#eventos', icon: 'party', label: 'Eventos' },
  { hash: '#sustentabilidade', icon: 'leaf', label: 'Valores' },
] as const;

const LANDING_ONLY_HASH = '#sustentabilidade';

// docs/preview/landing.html header; on the other pages the links go back to the landing sections.
export function ShowcaseNav({ isLanding }: { readonly isLanding: boolean }): ReactNode {
  const isScrolled = useIsScrolled();
  const siteName = useSiteName();
  const sections = isLanding ? SECTIONS : SECTIONS.filter((section) => section.hash !== LANDING_ONLY_HASH);
  return (
    <header className={isScrolled ? 'site-nav is-scrolled' : 'site-nav'}>
      <Link className="logo" to={isLanding ? { hash: '#topo' } : '/'} aria-label={`${siteName}, início`}>
        <BrandImage variant="mark" className="logo-mark" alt="" />
        <span>{siteName}</span>
      </Link>
      <nav aria-label="Seções">
        {sections.map((section) => (
          <Link key={section.hash} to={{ pathname: '/', hash: section.hash }}><Icon name={section.icon} />{section.label}</Link>
        ))}
        <Link to="/novidades"><Icon name="sparkles" />Novidades</Link>
      </nav>
      <Link className="icon-button account-link" to="/conta" aria-label="Minha conta" title="Minha conta"><Icon name="user" /></Link>
      {isLanding && (
        <Link className="btn btn-primary" to={{ hash: '#disponibilidade' }}><Icon name="calendar" /><span>Reservar</span></Link>
      )}
    </header>
  );
}
