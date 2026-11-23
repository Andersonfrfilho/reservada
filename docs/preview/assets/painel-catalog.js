// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Catalog list of the panel: search, type/status filters and row actions.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const ALL = 'all';
  const status = new Map();
  const extraProducts = [];
  const overrides = new Map();
  const SITE_IDS = new Set(['casa', 'chale1', 'chale2', 'chale3', 'chale4', 'chale5', 'evento-semana', 'evento-fim-de-semana', 'evento-master', 'festa-casa-da-roca']);

  function catalogProducts() {
    return [...V.panelModules.lodgingProducts(), ...V.panelModules.SERVICE_PRODUCTS, ...extraProducts].map((product) => ({ ...product, ...overrides.get(product.id) }));
  }

  function isActive(productId) {
    return status.get(productId) !== 'paused';
  }

  function siteHref(product) {
    if (SITE_IDS.has(product.id)) return `detalhe.html?id=${product.id}`;
    return product.category === 'restaurant' ? 'detalhe.html?id=restaurante' : '';
  }

  function categoryLabel(product) {
    return V.panelModules.PRODUCT_CATEGORIES.find((category) => category.id === product.category)?.label ?? 'Produto';
  }

  function rowHtml(product) {
    const active = isActive(product.id);
    const thumb = product.photo ? `<img src="${V.unitPhoto(product.photo)}" alt="" width="48" height="48" loading="lazy">` : `<span class="pay-icon">${V.icon(product.icon ?? 'sparkles')}</span>`;
    const example = product.category === 'restaurant' || product.category === 'extras' ? '<span class="catalog-example" data-tip="Não está no documento do cliente: confirmar antes de publicar">exemplo</span>' : '';
    const note = product.note ? `<small class="catalog-note">${V.icon('bell')}${esc(product.note)}</small>` : '';
    const site = siteHref(product);
    const siteLink = site ? `<a class="btn btn-ghost btn-small" href="${site}" target="_blank" rel="noopener">${V.icon('arrow-right')}<span>Ver no site</span></a>` : '';
    return `<li class="catalog-row${active ? '' : ' is-paused'}" data-product-row="${product.id}"><a class="catalog-main" href="#products/${product.id}">${thumb}<span><strong>${esc(product.name)}</strong>${example}<small>${esc(categoryLabel(product))} · ${esc(product.detail ?? (product.capacity > 1 ? `${product.capacity} vagas por dia` : ''))}</small>${note}</span></a><span class="catalog-price"><strong>${V.formatBRL(product.price)}</strong><small>${esc(product.unit)}</small></span><span class="catalog-status ${active ? 'is-active' : 'is-paused'}">${V.icon(active ? 'check-circle' : 'x-circle')}${active ? 'Ativo' : 'Pausado'}</span><span class="catalog-actions"><a class="btn btn-primary btn-small" href="#products/${product.id}">${V.icon('edit')}<span>Editar</span></a>${siteLink}<button type="button" class="btn btn-ghost btn-small" data-duplicate="${product.id}">${V.icon('copy')}<span>Duplicar</span></button><button type="button" class="btn btn-ghost btn-small" data-toggle-sale="${product.id}">${V.icon(active ? 'lock' : 'check')}<span>${active ? 'Pausar venda' : 'Reativar venda'}</span></button></span></li>`;
  }

  function catalogListHtml(state) {
    const query = (state.query ?? '').toLowerCase();
    const products = catalogProducts().filter((product) => (state.category === ALL || product.category === state.category)
      && (state.status === ALL || (state.status === 'active') === isActive(product.id))
      && (!query || product.name.toLowerCase().includes(query)));
    const categories = [{ id: ALL, label: 'Todos' }, ...V.panelModules.PRODUCT_CATEGORIES].map((category) => `<button type="button" class="filter" data-catalog-category="${category.id}" aria-pressed="${state.category === category.id}">${category.label}</button>`).join('');
    const statuses = [[ALL, 'Todos'], ['active', 'Ativos'], ['paused', 'Pausados']].map(([id, label]) => `<button type="button" class="filter" data-catalog-status="${id}" aria-pressed="${state.status === id}">${label}</button>`).join('');
    const rows = products.map(rowHtml).join('') || '<li class="table-empty">Nenhum produto neste filtro.</li>';
    return `<div class="catalog-toolbar"><label class="catalog-find">${V.icon('search')}<input type="search" data-catalog-search placeholder="Buscar produto" value="${esc(state.query ?? '')}" aria-label="Buscar produto"></label><a class="btn btn-primary" href="#products/novo">${V.icon('plus')}<span>Novo produto</span></a></div><div class="filters" role="group" aria-label="Tipo">${categories}</div><div class="filters" role="group" aria-label="Status">${statuses}</div><ul class="catalog-rows">${rows}</ul>`;
  }

  function handleCatalogClick(event, state) {
    const category = event.target.closest('[data-catalog-category]');
    const statusButton = event.target.closest('[data-catalog-status]');
    const toggle = event.target.closest('[data-toggle-sale]');
    const duplicate = event.target.closest('[data-duplicate]');
    if (category) state.category = category.dataset.catalogCategory;
    else if (statusButton) state.status = statusButton.dataset.catalogStatus;
    else if (toggle) {
      const id = toggle.dataset.toggleSale;
      status.set(id, isActive(id) ? 'paused' : 'active');
      V.showToast(isActive(id) ? 'Venda reativada' : 'Venda pausada');
    } else if (duplicate) {
      const source = catalogProducts().find((product) => product.id === duplicate.dataset.duplicate);
      extraProducts.push({ ...source, id: `${source.id}-copia-${extraProducts.length + 1}`, name: `${source.name} (cópia)` });
      V.showToast('Produto duplicado como pausado');
      status.set(extraProducts[extraProducts.length - 1].id, 'paused');
    } else return false;
    return true;
  }

  V.panelCatalog = { catalogProducts, catalogListHtml, handleCatalogClick, isActive, setStatus: (id, value) => status.set(id, value), setOverride: (id, values) => overrides.set(id, values), siteHref, addProduct: (product) => extraProducts.push(product) };
}(window));
