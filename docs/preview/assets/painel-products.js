// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = V.escapeHtml;
  const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const STATE_LABELS = { free: 'Livre', few: 'Últimas vagas', full: 'Esgotado', closed: 'Fechado' };
  const PERIODS = [14, 30];
  const TABS = [{ id: 'availability', label: 'Disponibilidade', icon: 'calendar' }, { id: 'catalog', label: 'Catálogo', icon: 'receipt' }];
  const ALL = 'all';

  function listProducts() {
    return [...V.panelModules.lodgingProducts(), ...V.panelModules.SERVICE_PRODUCTS];
  }

  function productIcon(product) {
    if (product.photo) return `<img src="${V.unitPhoto(product.photo)}" alt="" width="34" height="34" loading="lazy">`;
    return `<span class="pay-icon">${V.icon(product.icon)}</span>`;
  }

  function cellContent(product, availability) {
    if (availability.state === 'closed') return '·';
    if (product.capacity === 1) return availability.state === 'free' ? V.icon('check') : V.icon('x');
    return String(availability.free);
  }

  function buildAvailability(state) {
    const days = Array.from({ length: state.period }, (_, index) => V.addDays(V.today, index));
    const products = listProducts().filter((product) => state.category === ALL || product.category === state.category);
    const head = days.map((date) => `<th scope="col" class="${date.getDay() === 0 || date.getDay() === 6 ? 'is-weekend' : ''}${V.findHoliday(date) ? ' is-holiday' : ''}"${V.findHoliday(date) ? ` title="${esc(V.findHoliday(date))}"` : ''}><small>${WEEKDAY_INITIALS[date.getDay()]}</small><span>${date.getDate()}</span></th>`).join('');
    const rows = products.map((product) => {
      const cells = days.map((date) => {
        const availability = V.panelModules.availabilityFor(product, date);
        const label = `${product.name}, ${V.formatWeekdayDate(date)}: ${STATE_LABELS[availability.state]}${product.capacity > 1 && availability.state !== 'closed' ? `, ${availability.free} vagas` : ''}`;
        return `<td><button type="button" class="av-cell is-${availability.state}" data-product="${product.id}" data-iso="${V.toISO(date)}" aria-label="${esc(label)}" title="${esc(label)}">${cellContent(product, availability)}</button></td>`;
      }).join('');
      const freeDays = days.filter((date) => ['free', 'few'].includes(V.panelModules.availabilityFor(product, date).state)).length;
      return `<tr><th scope="row"><span class="av-product">${productIcon(product)}<span><strong>${esc(product.name)}</strong><small>${freeDays} de ${state.period} dias com vaga</small></span></span></th>${cells}</tr>`;
    }).join('');
    const categoryChips = [{ id: ALL, label: 'Todos', icon: 'sparkles' }, ...V.panelModules.PRODUCT_CATEGORIES].map((category) => `<button type="button" class="filter" data-category="${category.id}" aria-pressed="${category.id === state.category}">${category.label}</button>`).join('');
    const periodChips = PERIODS.map((period) => `<button type="button" class="filter" data-period="${period}" aria-pressed="${period === state.period}">${period} dias</button>`).join('');
    const legend = Object.entries(STATE_LABELS).map(([id, label]) => `<li><i class="av-swatch is-${id}"></i>${label}</li>`).join('');
    return `<div class="booking-toolbar"><div class="filters" role="group" aria-label="Categoria">${categoryChips}</div><div class="filters" role="group" aria-label="Período">${periodChips}</div></div><ul class="legend">${legend}<li>Números = vagas no dia</li></ul><div class="av-scroll" tabindex="0" aria-label="Disponibilidade por produto e dia"><table class="av-table"><thead><tr><th scope="col">Produto</th>${head}</tr></thead><tbody>${rows}</tbody></table></div><p class="av-detail" aria-live="polite">${V.icon('search')}Toque num dia para ver o detalhe.</p>`;
  }

  function buildCatalog(state) {
    const products = listProducts();
    return V.panelModules.PRODUCT_CATEGORIES.map((category) => {
      const cards = products.filter((product) => product.category === category.id).map((product) => {
        const isPaused = state.paused.has(product.id);
        const detail = product.detail ?? (product.capacity > 1 ? `${product.capacity} vagas por dia` : '');
        return `<li class="product-card${isPaused ? ' is-paused' : ''}">${productIcon(product)}<span class="product-info"><strong>${esc(product.name)}</strong><small>${esc(detail)}</small></span><span class="product-price"><strong>${V.formatBRL(product.price)}</strong><small>${esc(product.unit)}</small></span><span class="product-actions"><button type="button" class="icon-button" data-edit-price="${product.id}" aria-label="Editar preço de ${esc(product.name)}">${V.icon('edit')}</button><button type="button" class="btn btn-ghost btn-small" data-pause="${product.id}">${isPaused ? 'Reativar' : 'Pausar venda'}</button></span></li>`;
      }).join('');
      return `<section class="catalog-group"><h3>${V.icon(category.icon)}${category.label}</h3><ul class="product-list">${cards}</ul></section>`;
    }).join('');
  }

  function describeCell(button) {
    const product = listProducts().find((entry) => entry.id === button.dataset.product);
    const date = V.parseISO(button.dataset.iso);
    const availability = V.panelModules.availabilityFor(product, date);
    const holiday = V.findHoliday(date);
    const vacancies = product.capacity > 1 && availability.state !== 'closed' ? ` · ${availability.free} de ${product.capacity} vagas` : '';
    return `${V.icon('calendar')}<strong>${esc(product.name)}</strong> · ${V.formatWeekdayDate(date)}${holiday ? ` (${esc(holiday)})` : ''}: ${STATE_LABELS[availability.state]}${vacancies} · ${V.formatBRL(product.price)} ${esc(product.unit)}`;
  }

  function openPriceEditor(product, onSave) {
    const modal = V.openModal({ title: `Preço · ${product.name}`, html: `<form class="invite-form" novalidate><label>Valor (${esc(product.unit)})<input name="price" type="number" min="1" step="1" value="${product.price}" inputmode="numeric"></label><p class="module-note">${V.icon('history')}A mudança vale para reservas novas e fica registrada na atividade.</p><button type="submit" class="btn btn-primary">${V.icon('check')}Salvar</button></form>` });
    const form = modal.element.querySelector('form');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const price = Number(form.elements.price.value);
      if (!(price > 0)) return form.elements.price.focus();
      onSave(price);
      return modal.close();
    });
  }

  function savePrice(product, price) {
    const unit = V.units.find((entry) => entry.id === product.id);
    const service = V.panelModules.SERVICE_PRODUCTS.find((entry) => entry.id === product.id);
    if (unit) unit.price = price;
    if (service) service.price = price;
    if (product.id === V.eventSpace.id) V.panelModules.eventPrice = price;
  }

  const productsState = { tab: 'availability', category: ALL, period: PERIODS[0], paused: new Set(), catalogCategory: ALL, catalogStatus: ALL, query: '' };

  function renderPanelProducts(view, productId) {
    if (productId) return V.renderProductEditor(view, productId);
    view.oninput = null;
    view.onchange = null;
    view.onclick = null;
    window.onbeforeunload = null;
    const state = productsState;
    const builders = { availability: buildAvailability, catalog: () => V.panelCatalog.catalogListHtml({ category: state.catalogCategory, status: state.catalogStatus, query: state.query }) };

    function draw() {
      const tabs = TABS.map((tab) => `<button type="button" class="module-tab" data-tab="${tab.id}" aria-pressed="${tab.id === state.tab}">${V.icon(tab.icon)}${tab.label}</button>`).join('');
      view.innerHTML = `<div class="module-tabs" role="group" aria-label="Seções de produtos">${tabs}</div><div class="module-body">${builders[state.tab](state)}</div>`;
    }

    view.oninput = (event) => {
      if (!event.target.matches('[data-catalog-search]')) return;
      state.query = event.target.value;
      draw();
      const search = view.querySelector('[data-catalog-search]');
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    };
    view.onclick = (event) => {
      const catalogState = { category: state.catalogCategory, status: state.catalogStatus };
      if (V.panelCatalog.handleCatalogClick(event, catalogState)) {
        Object.assign(state, { catalogCategory: catalogState.category, catalogStatus: catalogState.status });
        return draw();
      }
      const target = event.target.closest('[data-tab], [data-category], [data-period], .av-cell, [data-edit-price], [data-pause]');
      if (!target) return undefined;
      if (target.dataset.tab) state.tab = target.dataset.tab;
      else if (target.dataset.category) state.category = target.dataset.category;
      else if (target.dataset.period) state.period = Number(target.dataset.period);
      else if (target.classList.contains('av-cell')) {
        view.querySelector('.av-detail').innerHTML = describeCell(target);
        return undefined;
      } else if (target.dataset.pause) {
        if (state.paused.has(target.dataset.pause)) state.paused.delete(target.dataset.pause);
        else state.paused.add(target.dataset.pause);
      } else {
        const product = listProducts().find((entry) => entry.id === target.dataset.editPrice);
        return openPriceEditor(product, (price) => { savePrice(product, price); draw(); });
      }
      return draw();
    };
    draw();
    return undefined;
  }

  V.renderPanelProducts = renderPanelProducts;
}(window));
