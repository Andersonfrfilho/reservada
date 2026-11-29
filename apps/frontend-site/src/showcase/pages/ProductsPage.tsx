// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useSiteName, useSitePresentation } from '../../context/SiteContext';
import { CatalogBar } from '../components/CatalogBar';
import { Icon } from '../components/Icon';
import { OfferCard } from '../components/OfferCard';
import { Pagination } from '../components/Pagination';
import { SeasonHighlights } from '../components/SeasonHighlights';
import { ShowcaseState } from '../components/ShowcaseState';
import { ALL_TYPES, PAGE_SIZE, matchesQuery, sortOffers, typeOf, useCatalogFilters } from '../hooks/useCatalogFilters';
import { useShowcase } from '../ShowcaseContext';
import { pluralize } from '../stayDates';

const DEFAULT_HEADING = 'Tudo o que oferecemos';

// Prototype products page. The date and people filters of the prototype compute live availability (Pacote B),
// so they stay out; type, search, sort and pages work as in the prototype.
export function ProductsPage(): ReactNode {
  const showcase = useShowcase();
  const filters = useCatalogFilters();
  const siteName = useSiteName();
  const lodgingTitle = useSitePresentation().lodging.title;
  const isLodgingList = filters.type === 'hospedagem';
  const heading = isLodgingList && lodgingTitle !== '' ? lodgingTitle : DEFAULT_HEADING;
  useEffect(() => {
    document.title = `${heading} — ${siteName}`;
  }, [heading, siteName]);
  const offers = showcase.status === 'ready' ? showcase.offers.all : [];
  const searchable = offers.filter((offer) => matchesQuery(offer, filters.query));
  const ofType = sortOffers(searchable.filter((offer) => filters.type === ALL_TYPES || typeOf(offer) === filters.type), filters.sort);
  const totalPages = Math.max(1, Math.ceil(ofType.length / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const countFor = (typeId: string): number => searchable.filter((offer) => typeId === ALL_TYPES || typeOf(offer) === typeId).length;

  function handlePage(next: number): void {
    filters.update({ page: next });
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <main className="catalog" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>Voltar ao início</span></Link>
      <h1>{heading}</h1>
      {isLodgingList && <SeasonHighlights />}
      <CatalogBar filters={filters} countFor={countFor} />
      {showcase.status !== 'ready' ? <ShowcaseState state={showcase} /> : (
        <>
          <p className="catalog-count" aria-live="polite">{pluralize(ofType.length, 'item', 'itens')}</p>
          <div className="offer-grid">
            {ofType.length === 0 && (
              <div className="catalog-empty">
                <Icon name="search" />
                <p>{filters.query === '' ? 'Nada nesta categoria ainda.' : `Nada encontrado para “${filters.query}”.`}</p>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => filters.update({ type: ALL_TYPES, query: '', page: 1 })}><Icon name="x" /><span>Limpar filtros</span></button>
              </div>
            )}
            {ofType.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" />)}
          </div>
          <Pagination page={page} totalPages={totalPages} onPage={handlePage} />
        </>
      )}
    </main>
  );
}
