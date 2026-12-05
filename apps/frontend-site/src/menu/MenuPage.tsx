// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { BrandImage } from '../components/BrandImage';
import { ColorModeToggle } from '../components/ColorModeToggle';
import { useIsTableBookingPublic, useSiteName, useSitePhotos, useSitePresentation } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { BookingProvider, useBooking } from '../showcase/BookingContext';
import { BrandIcon } from '../components/BrandIcon';
import { Icon } from '../showcase/components/Icon';
import { PhotoImage } from '../showcase/components/PhotoImage';
import { ShowcaseState } from '../showcase/components/ShowcaseState';
import { trackWhatsAppClick } from '../lib/tracking';
import { useWhatsAppUrl } from '../showcase/hooks/useWhatsAppUrl';
import { useShowcase } from '../showcase/ShowcaseContext';
import { MenuDish } from './MenuDish';
import { SectionNote } from '../showcase/components/SectionNote';
import { sectionNotesOf } from '../showcase/menuSectionNotes';
import { MenuNoticeDialog } from './MenuNoticeDialog';
import { wasMenuNoticeSeen } from './menuNoticeSession';
import { filterMenuSections, toSectionAnchor } from './menuSearch';
import { useActiveSection } from './useActiveSection';

const PHOTO_STRIP_LIMIT = 8;

function MenuBody(): ReactNode {
  const showcase = useShowcase();
  const siteName = useSiteName();
  const { restaurant, menuNotice } = useSitePresentation();
  const photos = useSitePhotos();
  const whatsAppUrl = useWhatsAppUrl();
  const { openTable } = useBooking();
  const isTableBookingPublic = useIsTableBookingPublic();
  const [query, setQuery] = useState('');
  const [isNoticeOpen, setIsNoticeOpen] = useState(() => !wasMenuNoticeSeen());
  const allSections = showcase.status === 'ready' ? showcase.offers.restaurant.menuSections ?? [] : [];
  const sections = useMemo(() => filterMenuSections({ sections: allSections, query }), [allSections, query]);
  const anchors = sections.map((section) => toSectionAnchor(section.name));
  const active = useActiveSection(anchors);
  const tabsRef = useRef<HTMLElement>(null);
  const hasPhotoColumn = allSections.some((section) => section.items.some((dish) => dish.photoUrl !== null));
  const stripPhotos = (photos.restaurant.length > 0 ? photos.restaurant : photos.gallery).slice(0, PHOTO_STRIP_LIMIT);

  // On a phone the sections are one scrollable row: keep the current one in view (horizontally only, the page does not move).
  useEffect(() => {
    const nav = tabsRef.current;
    const tab = nav?.querySelector<HTMLElement>('a.is-active');
    if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) return;
    const left = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [active]);

  useEffect(() => {
    document.title = t('menu.documentTitle', { siteName });
  }, [siteName]);

  return (
    <div className="table-menu">
      <header className="table-menu-header">
        <Link className="table-menu-back" to="/" data-tip={t('menu.backToSite')}><Icon name="arrow-left" /><span>{t('menu.back')}</span></Link>
        <BrandImage variant="mark" className="table-menu-mark" alt="" />
        <div>
          <h1>{siteName}</h1>
          <p>{t('menu.title')}{restaurant.headline !== '' ? ` · ${restaurant.headline}` : ''}</p>
        </div>
        <ColorModeToggle />
      </header>
      {stripPhotos.length > 0 && (
        <ul className="table-menu-strip" aria-label={t('menu.photosLabel')}>
          {stripPhotos.map((src, index) => <li key={src}><PhotoImage src={src} alt={t('menu.photoAlt', { number: index + 1 })} loading="lazy" decoding="async" /></li>)}
        </ul>
      )}
      <div className="table-menu-bar">
        <label className="table-menu-search">
          <Icon name="search" />
          <span className="visually-hidden">{t('menu.searchLabel')}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('menu.searchPlaceholder')} autoComplete="off" />
        </label>
        {sections.length > 0 && (
          <nav ref={tabsRef} className="table-menu-tabs" aria-label={t('menu.sectionsLabel')}>
            {sections.map((section) => {
              const anchor = toSectionAnchor(section.name);
              return <a key={anchor} href={`#${anchor}`} className={anchor === active ? 'is-active' : undefined} aria-current={anchor === active ? 'true' : undefined}>{section.name}</a>;
            })}
          </nav>
        )}
      </div>
      <main className="table-menu-main">
        {showcase.status !== 'ready' ? <ShowcaseState state={showcase} /> : null}
        {showcase.status === 'ready' && allSections.length === 0 ? <p className="table-menu-empty">{t('menu.notPublished')}</p> : null}
        {showcase.status === 'ready' && allSections.length > 0 && sections.length === 0 ? <p className="table-menu-empty" role="status">{t('menu.noResults', { query })}</p> : null}
        {sections.map((section) => (
          <section key={section.name} id={toSectionAnchor(section.name)} className="table-menu-section" aria-labelledby={`${toSectionAnchor(section.name)}-title`}>
            <h2 id={`${toSectionAnchor(section.name)}-title`}>{section.name}</h2>
            <SectionNote text={sectionNotesOf(section.items).intro} />
            <ul>{section.items.map((dish) => <MenuDish key={dish.id} dish={dish} hasPhotoColumn={hasPhotoColumn} />)}</ul>
            <SectionNote text={sectionNotesOf(section.items).footer} />
          </section>
        ))}
      </main>
      <footer className="table-menu-footer">
        {isTableBookingPublic
          ? <button type="button" className="btn btn-primary" onClick={openTable}><Icon name="utensils" />{t('menu.advanceOrder')}</button>
          : <Link className="btn btn-primary" to="/conta"><Icon name="user" />{t('menu.stayingHere')}</Link>}
        {whatsAppUrl !== undefined && <a className="btn btn-ghost" href={whatsAppUrl} onClick={trackWhatsAppClick} target="_blank" rel="noreferrer"><BrandIcon brand="whatsapp" className="icon-lg" />WhatsApp</a>}
      </footer>
      {isNoticeOpen && menuNotice?.isEnabled === true && <MenuNoticeDialog notice={menuNotice} onClose={() => setIsNoticeOpen(false)} />}
    </div>
  );
}

// Table / QR menu: the company's own catalog without the site navigation, made to be read on a phone at the table.
export function MenuPage(): ReactNode {
  return (
    <BookingProvider>
      <div className="showcase table-menu-page"><MenuBody /></div>
    </BookingProvider>
  );
}
