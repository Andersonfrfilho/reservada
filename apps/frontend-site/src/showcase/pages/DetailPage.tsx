// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useSiteName } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { AddonsList } from '../components/AddonsList';
import { BookingBox } from '../components/BookingBox';
import { DetailGallery } from '../components/DetailGallery';
import { Icon } from '../components/Icon';
import { LinkedText } from '../components/LinkedText';
import { OfferCard } from '../components/OfferCard';
import { PillList } from '../components/PillList';
import { RestaurantMenu } from '../components/RestaurantMenu';
import { RestaurantSummary } from '../components/RestaurantSummary';
import { SeasonHighlights } from '../components/SeasonHighlights';
import { ShowcaseState } from '../components/ShowcaseState';
import type { Offer, OfferItem } from '../offer.types';
import { useShowcase } from '../ShowcaseContext';

const BACK_LINKS = { lodging: '/#hospedagem', event: '/#eventos', restaurant: '/#restaurante' } as const;
const SECTION_TITLES = [
  { key: 'amenities', titleKey: 'detail.sections.amenities', icon: 'check-circle' },
  { key: 'included', titleKey: 'detail.sections.included', icon: 'sparkles' },
  { key: 'schedule', titleKey: 'detail.sections.schedule', icon: 'clock' },
  { key: 'rules', titleKey: 'detail.sections.rules', icon: 'shield' },
] as const;

function DetailSection({ title, icon, items }: { readonly title: string; readonly icon: string; readonly items: readonly OfferItem[] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <section className="detail-card" data-reveal="">
      <h2><Icon name={icon} />{title}</h2>
      <ul className="detail-list">{items.map((item) => <li key={item.label}><Icon name={item.icon} /><span><LinkedText text={item.label} /></span></li>)}</ul>
    </section>
  );
}

function OfferDetail({ offer, related }: { readonly offer: Offer; readonly related: readonly Offer[] }): ReactNode {
  return (
    <>
      <div className="detail-head">
        <Link className="detail-back" to={BACK_LINKS[offer.kind]}><Icon name="arrow-left" /><span>{t('detail.back')}</span></Link>
        <span className="offer-eyebrow">{offer.eyebrow}</span>
        <h1>{offer.title}</h1>
        <p className="detail-summary">{offer.summary}</p>
        <PillList pills={offer.pills} />
        {offer.kind === 'lodging' && <SeasonHighlights packageId={offer.id} />}
      </div>
      <DetailGallery key={offer.id} photos={offer.photos} kind={offer.kind} />
      <div className="detail-layout">
        {offer.kind === 'restaurant' ? (
          <>
            <div className="detail-main"><RestaurantMenu sections={offer.menuSections ?? []} /></div>
            <RestaurantSummary offer={offer} />
          </>
        ) : (
          <>
            <div className="detail-main">
              {SECTION_TITLES.map((section) => <DetailSection key={section.key} title={t(section.titleKey)} icon={section.icon} items={offer[section.key]} />)}
              <AddonsList offer={offer} />
            </div>
            <BookingBox offer={offer} />
          </>
        )}
      </div>
      {related.length > 0 && (
        <section className="detail-related">
          <h2>{t('detail.related')}</h2>
          <div className="offer-grid">{related.map((other) => <OfferCard key={other.id} offer={other} variant="compact" />)}</div>
        </section>
      )}
    </>
  );
}

// Prototype detail page (?id=…), filled from the catalog.
export function DetailPage(): ReactNode {
  const showcase = useShowcase();
  const siteName = useSiteName();
  const offerId = useSearchParams()[0].get('id') ?? '';
  const offers = showcase.status === 'ready' ? showcase.offers.all : [];
  const offer = offers.find((candidate) => candidate.id === offerId);
  useEffect(() => {
    if (offer !== undefined) document.title = `${offer.title} — ${siteName}`;
  }, [offer, siteName]);
  if (showcase.status !== 'ready') return <main className="detail" id="detail"><ShowcaseState state={showcase} /></main>;
  return (
    <main className="detail" id="detail">
      {offer === undefined ? (
        <div className="detail-head">
          <h1>{t('detail.notFound.title')}</h1>
          <p className="detail-summary">{t('detail.notFound.hint')}</p>
          <Link className="btn btn-primary" to="/#hospedagem"><Icon name="arrow-left" /><span>{t('detail.notFound.viewLodging')}</span></Link>
        </div>
      ) : (
        <OfferDetail offer={offer} related={offers.filter((other) => other.id !== offer.id && other.kind === offer.kind)} />
      )}
    </main>
  );
}
