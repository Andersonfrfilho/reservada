// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  const PAGE_SIZE = 6;
  const ALL = 'todos';
  const SORTS = ['relevancia', 'preco', 'capacidade'];
  const SEARCH_DELAY_MS = 200;
  const filtersNode = document.getElementById('catalogFilters');
  const gridNode = document.getElementById('catalogGrid');
  const countNode = document.getElementById('catalogCount');
  const paginationNode = document.getElementById('catalogPagination');
  const searchInput = document.getElementById('catalogSearch');
  const sortSelect = document.getElementById('catalogSort');

  function readState() {
    const params = new URLSearchParams(window.location.search);
    const type = V.CATALOG_TYPES.some((entry) => entry.id === params.get('tipo')) ? params.get('tipo') : ALL;
    const sort = SORTS.includes(params.get('ordem')) ? params.get('ordem') : SORTS[0];
    const page = Math.max(1, Number.parseInt(params.get('pagina') ?? '1', 10) || 1);
    return { type, sort, page, query: params.get('busca') ?? '' };
  }

  const state = readState();

  function writeState() {
    const params = new URLSearchParams();
    if (state.type !== ALL) params.set('tipo', state.type);
    if (state.sort !== SORTS[0]) params.set('ordem', state.sort);
    if (state.query) params.set('busca', state.query);
    if (state.page > 1) params.set('pagina', String(state.page));
    const search = params.toString();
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

  function priceOf(offer) {
    const digits = offer.prices[0].value.replace(/\D/g, '');
    return digits ? Number(digits) : Number.POSITIVE_INFINITY;
  }

  function sortOffers(offers) {
    if (state.sort === 'preco') return [...offers].sort((first, second) => priceOf(first) - priceOf(second));
    if (state.sort === 'capacidade') return [...offers].sort((first, second) => second.capacity - first.capacity);
    return offers;
  }

  function renderFilters(searchable) {
    const countFor = (typeId) => searchable.filter((offer) => typeId === ALL || V.catalogTypeOf(offer).id === typeId).length;
    const pills = [{ id: ALL, label: 'Todos', icon: 'sparkles' }, ...V.CATALOG_TYPES];
    filtersNode.innerHTML = pills.map((pill) => `<button type="button" class="filter-pill" data-type="${pill.id}" aria-pressed="${state.type === pill.id}">${V.icon(pill.icon)}<span>${pill.label}</span><span class="filter-count">${countFor(pill.id)}</span></button>`).join('');
  }

  function pageButton(params) {
    const { page, label, attributes, extraClass } = params;
    return `<button type="button" class="page-button${extraClass ? ` ${extraClass}` : ''}" data-page="${page}" ${attributes ?? ''}>${label}</button>`;
  }

  function renderPagination(totalPages) {
    if (totalPages <= 1) {
      paginationNode.innerHTML = '';
      return;
    }
    const numbers = Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => pageButton({ page, label: String(page), attributes: `aria-label="Página ${page}"${page === state.page ? ' aria-current="page"' : ''}` })).join('');
    const previous = pageButton({ page: state.page - 1, label: `${V.icon('chevron-left')}<span>Anterior</span>`, attributes: `aria-label="Página anterior"${state.page === 1 ? ' disabled' : ''}`, extraClass: 'is-step' });
    const next = pageButton({ page: state.page + 1, label: `<span>Próxima</span>${V.icon('chevron-right')}`, attributes: `aria-label="Próxima página"${state.page === totalPages ? ' disabled' : ''}`, extraClass: 'is-step' });
    paginationNode.innerHTML = `${previous}<span class="page-numbers">${numbers}</span><span class="page-status">Página ${state.page} de ${totalPages}</span>${next}`;
  }

  function renderEmpty() {
    gridNode.innerHTML = `<div class="catalog-empty">${V.icon('search')}<p>Nada encontrado para “${V.escapeHtml(state.query)}”.</p><button type="button" class="btn btn-ghost btn-small" data-clear-search>${V.icon('x')}<span>Limpar busca</span></button></div>`;
  }

  function render() {
    const searchable = V.allOffers().filter(matchesQuery);
    const filtered = sortOffers(searchable.filter((offer) => state.type === ALL || V.catalogTypeOf(offer).id === state.type));
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    state.page = Math.min(state.page, totalPages);
    renderFilters(searchable);
    countNode.textContent = filtered.length === 1 ? '1 item' : `${filtered.length} itens`;
    gridNode.textContent = '';
    if (filtered.length === 0) renderEmpty();
    filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE).forEach((offer) => gridNode.append(V.renderOfferCard(offer, 'compact')));
    V.observeReveals(gridNode);
    renderPagination(totalPages);
    writeState();
  }

  function update(changes) {
    Object.assign(state, changes);
    render();
  }

  filtersNode.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-type]');
    if (pill) update({ type: pill.dataset.type, page: 1 });
  });
  paginationNode.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    update({ page: Number(button.dataset.page) });
    document.getElementById('catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  gridNode.addEventListener('click', (event) => {
    if (!event.target.closest('[data-clear-search]')) return;
    searchInput.value = '';
    update({ query: '', page: 1 });
  });
  let searchTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => update({ query: searchInput.value.trim(), page: 1 }), SEARCH_DELAY_MS);
  });
  sortSelect.addEventListener('change', () => update({ sort: sortSelect.value, page: 1 }));

  searchInput.value = state.query;
  sortSelect.value = state.sort;
  render();
}());
