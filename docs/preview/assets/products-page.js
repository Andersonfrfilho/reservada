// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  const PAGE_SIZE = 6;
  const ALL = 'todos';
  const SORTS = [{ id: 'relevancia', label: 'Relevância' }, { id: 'preco', label: 'Menor preço' }, { id: 'capacidade', label: 'Maior capacidade' }];
  const SEARCH_DELAY_MS = 200;
  const node = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);

  function readState() {
    const type = V.CATALOG_TYPES.some((entry) => entry.id === params.get('tipo')) ? params.get('tipo') : ALL;
    const sort = SORTS.some((entry) => entry.id === params.get('ordem')) ? params.get('ordem') : SORTS[0].id;
    const page = Math.max(1, Number.parseInt(params.get('pagina') ?? '1', 10) || 1);
    return { type, sort, page, query: params.get('busca') ?? '' };
  }

  const state = readState();
  const checkInParam = params.get('entrada');
  const checkOutParam = params.get('saida');
  const hasDates = Boolean(checkInParam && checkOutParam && checkInParam < checkOutParam);
  const people = Number(params.get('pessoas'));
  const fields = V.createBookingFields({
    datesRoot: node('datesField'),
    guestsRoot: node('guestsField'),
    initial: hasDates ? { checkIn: V.parseISO(checkInParam), checkOut: V.parseISO(checkOutParam), adults: people >= 1 ? people : 2, children: 0 } : { startEmpty: true, adults: people >= 1 ? people : 2, children: 0 },
    onChange: () => update({ page: 1 })
  });
  const sortMenu = V.createSortMenu({ root: node('sortMenu'), label: 'Ordenar', options: SORTS, value: state.sort, onChange: (sort) => update({ sort, page: 1 }) });

  function selection() {
    const current = fields.getSelection();
    return current.checkIn && current.checkOut ? current : null;
  }

  function writeState() {
    const next = new URLSearchParams();
    const current = selection();
    if (state.type !== ALL) next.set('tipo', state.type);
    if (state.sort !== SORTS[0].id) next.set('ordem', state.sort);
    if (state.query) next.set('busca', state.query);
    if (current) {
      next.set('entrada', V.toISO(current.checkIn));
      next.set('saida', V.toISO(current.checkOut));
      next.set('pessoas', String(current.guests));
    }
    if (state.page > 1) next.set('pagina', String(state.page));
    const search = next.toString();
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
  }

  function normalize(text) {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function matchesQuery(offer) {
    if (!state.query) return true;
    const haystack = normalize([offer.title, offer.summary, offer.eyebrow, ...offer.pills.map((pill) => pill.label)].join(' '));
    return normalize(state.query).split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
  }

  function priceOf(offer, availability) {
    const digits = (availability?.price ?? offer.prices[0]).value.replace(/\D/g, '');
    return digits ? Number(digits) : Number.POSITIVE_INFINITY;
  }

  function sortOffers(offers, availability) {
    if (state.sort === 'preco') return [...offers].sort((first, second) => priceOf(first, availability?.get(first.id)) - priceOf(second, availability?.get(second.id)));
    if (state.sort === 'capacidade') return [...offers].sort((first, second) => second.capacity - first.capacity);
    return offers;
  }

  function renderFilters(searchable) {
    const countFor = (typeId) => searchable.filter((offer) => typeId === ALL || V.catalogTypeOf(offer).id === typeId).length;
    const pills = [{ id: ALL, label: 'Todos', icon: 'sparkles' }, ...V.CATALOG_TYPES];
    node('catalogFilters').innerHTML = pills.map((pill) => `<button type="button" class="filter-pill" data-type="${pill.id}" aria-pressed="${state.type === pill.id}">${V.icon(pill.icon)}<span>${pill.label}</span><span class="filter-count">${countFor(pill.id)}</span></button>`).join('');
  }

  function renderChips(current) {
    const chips = [];
    if (state.type !== ALL) chips.push(['type', V.CATALOG_TYPES.find((entry) => entry.id === state.type).label]);
    if (current) chips.push(['dates', `${V.formatRangeLabel(current.checkIn, current.checkOut)} · ${V.pluralize(current.guests, 'pessoa', 'pessoas')}`]);
    if (state.query) chips.push(['query', `“${state.query}”`]);
    node('activeChips').innerHTML = chips.map(([key, label]) => `<button type="button" class="active-chip" data-clear-filter="${key}" aria-label="Remover filtro ${V.escapeHtml(label)}"><span>${V.escapeHtml(label)}</span>${V.icon('x')}</button>`).join('');
    node('filtersCount').textContent = chips.length ? `(${chips.length})` : '';
  }

  function renderPagination(totalPages) {
    if (totalPages <= 1) {
      node('catalogPagination').innerHTML = '';
      return;
    }
    const button = (page, label, attributes, extraClass) => `<button type="button" class="page-button${extraClass ? ` ${extraClass}` : ''}" data-page="${page}" ${attributes}>${label}</button>`;
    const numbers = Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => button(page, String(page), `aria-label="Página ${page}"${page === state.page ? ' aria-current="page"' : ''}`)).join('');
    node('catalogPagination').innerHTML = `${button(state.page - 1, `${V.icon('chevron-left')}<span>Anterior</span>`, `aria-label="Página anterior"${state.page === 1 ? ' disabled' : ''}`, 'is-step')}<span class="page-numbers">${numbers}</span><span class="page-status">Página ${state.page} de ${totalPages}</span>${button(state.page + 1, `<span>Próxima</span>${V.icon('chevron-right')}`, `aria-label="Próxima página"${state.page === totalPages ? ' disabled' : ''}`, 'is-step')}`;
  }

  function cardOptions(offer, availability, current) {
    if (!current) return {};
    return { availability: availability.get(offer.id), stayQuery: V.stayQuery(current), eventDateISO: V.toISO(current.checkIn), guests: current.guests };
  }

  function render() {
    const current = selection();
    const searchable = V.allOffers().filter(matchesQuery);
    const ofType = searchable.filter((offer) => state.type === ALL || V.catalogTypeOf(offer).id === state.type);
    const availability = current ? V.catalogAvailability(ofType, current) : null;
    const free = sortOffers(availability ? ofType.filter((offer) => availability.get(offer.id).available) : ofType, availability);
    const busy = availability ? ofType.filter((offer) => !availability.get(offer.id).available) : [];
    const totalPages = Math.max(1, Math.ceil(free.length / PAGE_SIZE));
    state.page = Math.min(state.page, totalPages);
    renderFilters(searchable);
    renderChips(current);
    node('catalogCount').textContent = `${V.pluralize(free.length, 'item', 'itens')}${current ? ' livres nessas datas' : ''}`;
    const grid = node('catalogGrid');
    grid.textContent = '';
    if (free.length === 0) grid.innerHTML = `<div class="catalog-empty">${V.icon('search')}<p>${state.query ? `Nada encontrado para “${V.escapeHtml(state.query)}”.` : 'Nada livre nessas datas.'}</p><button type="button" class="btn btn-ghost btn-small" data-clear-filter="all">${V.icon('x')}<span>Limpar filtros</span></button></div>`;
    free.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE).forEach((offer) => grid.append(V.renderOfferCard(offer, 'compact', cardOptions(offer, availability, current))));
    const busyBlock = node('unavailableBlock');
    busyBlock.hidden = busy.length === 0;
    busyBlock.querySelector('summary span').textContent = `Indisponíveis nessas datas (${busy.length})`;
    const busyGrid = busyBlock.querySelector('.offer-grid');
    busyGrid.textContent = '';
    busy.forEach((offer) => busyGrid.append(V.renderOfferCard(offer, 'compact', cardOptions(offer, availability, current))));
    V.observeReveals(grid);
    V.observeReveals(busyGrid);
    renderPagination(totalPages);
    writeState();
  }

  function update(changes) {
    Object.assign(state, changes);
    render();
  }

  function clearFilter(key) {
    if (key === 'type' || key === 'all') state.type = ALL;
    if (key === 'dates' || key === 'all') fields.clearDates();
    if (key === 'query' || key === 'all') {
      state.query = '';
      node('catalogSearch').value = '';
    }
    update({ page: 1 });
  }

  function setSheetOpen(isOpen) {
    node('catalogTools').classList.toggle('is-open', isOpen);
    node('filtersToggle').setAttribute('aria-expanded', String(isOpen));
    document.documentElement.classList.toggle('is-scroll-locked', isOpen);
    if (isOpen) node('catalogTools').querySelector('.filter-pill')?.focus();
    else node('filtersToggle').focus();
  }

  node('catalogFilters').addEventListener('click', (event) => {
    const pill = event.target.closest('[data-type]');
    if (pill) update({ type: pill.dataset.type, page: 1 });
  });
  node('catalogPagination').addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    update({ page: Number(button.dataset.page) });
    node('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.addEventListener('click', (event) => {
    const clear = event.target.closest('[data-clear-filter]');
    if (clear) clearFilter(clear.dataset.clearFilter);
  });
  let searchTimer;
  node('catalogSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => update({ query: node('catalogSearch').value.trim(), page: 1 }), SEARCH_DELAY_MS);
  });
  node('filtersToggle').addEventListener('click', () => setSheetOpen(true));
  node('catalogTools').querySelectorAll('[data-sheet-close]').forEach((button) => button.addEventListener('click', () => setSheetOpen(false)));
  node('catalogTools').addEventListener('keydown', (event) => { if (event.key === 'Escape' && node('catalogTools').classList.contains('is-open')) setSheetOpen(false); });

  node('catalogSearch').value = state.query;
  sortMenu.setValue(state.sort);
  render();
}());
