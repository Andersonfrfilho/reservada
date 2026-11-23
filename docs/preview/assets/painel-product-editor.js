// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const S = () => V.productSections;
  const D = () => V.productDraft;
  const NUMBER_FIELDS = new Set(['order', 'capacity', 'beds', 'baths', 'parking', 'price', 'weekendSurcharge', 'minNights', 'deposit', 'dailyCapacity']);

  function tabsFor(draft) {
    const tabs = [['general', 'Geral', 'edit'], ['photos', 'Fotos', 'camera'], ['capacity', 'Capacidade', 'users'], ['pricing', 'Preço', 'wallet'], ['availability', 'Disponibilidade', 'calendar'], ['rules', 'Regras e incluso', 'shield']];
    if (draft.category === 'restaurant' || draft.category === 'extras') tabs.push(['vacancies', 'Vagas por dia', 'clock']);
    return tabs;
  }

  function quoteHtml(draft, root) {
    const result = D().quote(draft, { checkInISO: root?.querySelector('[data-quote-date]')?.value || V.toISO(V.addDays(V.today, 4)), nights: Number(root?.querySelector('[data-quote-nights]')?.value) || 2, guests: Number(root?.querySelector('[data-quote-guests]')?.value) || 2 });
    return `<ul class="ed-quote-lines">${result.lines.map((line) => `<li>${V.escapeHtml(line)}</li>`).join('')}</ul><strong class="ed-quote-total">${result.total === null ? 'Sob consulta' : V.formatBRL(result.total)}</strong>`;
  }

  function sectionHtml(tab, draft) {
    if (tab === 'pricing') return S().pricing(draft, quoteHtml(draft));
    return S()[tab](draft);
  }

  function renderProductEditor(view, productId) {
    const product = V.panelCatalog.catalogProducts().find((entry) => entry.id === productId);
    const draft = product ? D().createDraft(product) : D().emptyDraft();
    const state = { tab: 'general', dirty: false, dragFrom: null };

    function paintPreview() {
      const preview = view.querySelector('[data-preview]');
      const card = V.renderOfferCard(D().previewOffer(draft), 'compact');
      card.removeAttribute('data-reveal');
      preview.innerHTML = `<div class="ed-detail-top"><span class="offer-eyebrow">Topo do detalhe</span><h3>${V.escapeHtml(draft.name)}</h3><p>${V.escapeHtml(draft.summary)}</p><ul class="pill-list">${V.pillsHtml(draft.amenities)}</ul></div>`;
      preview.prepend(card);
      view.querySelector('[data-save-state]').textContent = state.dirty ? 'Alterações não salvas' : 'Tudo salvo';
      view.querySelector('.ed-savebar').classList.toggle('is-dirty', state.dirty);
      const quote = view.querySelector('[data-quote-result]');
      if (quote) quote.innerHTML = quoteHtml(draft, view);
    }

    function paint() {
      const tabs = tabsFor(draft).map(([id, label, icon]) => `<button type="button" class="module-tab" data-editor-tab="${id}" aria-pressed="${id === state.tab}">${V.icon(icon)}${label}</button>`).join('');
      const site = product ? V.panelCatalog.siteHref(product) : '';
      view.innerHTML = `<div class="ed-head"><a class="ed-back" href="#products">${V.icon('arrow-left')}<span>Catálogo</span></a><h2>${V.escapeHtml(draft.name)}</h2><span class="catalog-status ${draft.status === 'active' ? 'is-active' : 'is-paused'}">${draft.status === 'active' ? 'Ativo' : 'Pausado'}</span>${site ? `<a class="btn btn-ghost btn-small" href="${site}" target="_blank" rel="noopener">${V.icon('arrow-right')}<span>Ver no site</span></a>` : ''}</div><div class="module-tabs" role="group" aria-label="Seções do produto">${tabs}</div><div class="ed-layout"><form class="ed-form" novalidate data-editor-form>${sectionHtml(state.tab, draft)}</form><aside class="ed-preview"><h3>${V.icon('camera')}Prévia no site</h3><div data-preview></div></aside></div><div class="ed-savebar"><span data-save-state></span><button type="button" class="btn btn-ghost" data-discard>Descartar</button><button type="button" class="btn btn-primary" data-save>${V.icon('check')}<span>Salvar</span></button></div>`;
      paintPreview();
    }

    function markDirty() {
      state.dirty = true;
      paintPreview();
    }

    function save() {
      V.panelCatalog.setStatus(draft.id, draft.status);
      V.panelCatalog.setOverride(draft.id, { name: draft.name, price: Number(draft.price) || 0, detail: draft.summary });
      if (draft.offer) Object.assign(draft.offer, { title: draft.name, summary: draft.summary, pills: draft.amenities, photos: draft.photos.map((photo) => photo.key) });
      if (draft.isNew) V.panelCatalog.addProduct({ id: `produto-${Date.now()}`, category: draft.category, name: draft.name, price: Number(draft.price) || 0, unit: D().PRICE_MODELS[draft.priceModel].toLowerCase(), capacity: draft.dailyCapacity, icon: 'sparkles', detail: draft.summary });
      state.dirty = false;
      V.showToast('Produto salvo');
      paint();
    }

    function handleInput(event) {
      const target = event.target;
      if (target.dataset.field) {
        const name = target.dataset.field;
        draft[name] = target.type === 'checkbox' ? target.checked : (NUMBER_FIELDS.has(name) ? Number(target.value) : target.value);
        if (name === 'summary') view.querySelector('[data-summary-count]').textContent = `${target.value.length}/${S().SUMMARY_LIMIT}`;
        if (name === 'priceModel') return paint();
      } else if (target.dataset.list) draft[target.dataset.list] = target.value.split('\n').map((line) => line.trim()).filter(Boolean);
      else if (target.dataset.photoCaption) draft.photos[Number(target.dataset.photoCaption)].caption = target.value;
      else if (target.dataset.photoLabel) draft.photos[Number(target.dataset.photoLabel)].label = target.value;
      else if (target.dataset.season) {
        const [index, key] = target.dataset.season.split(':');
        draft.seasons[Number(index)][key] = target.value;
      } else if (target.dataset.occupy) draft.occupiedUnits = [...view.querySelectorAll('[data-occupy]:checked')].map((box) => box.dataset.occupy);
      else if (!target.closest('.ed-quote')) return undefined;
      return target.closest('.ed-quote') ? paintPreview() : markDirty();
    }

    function movePhoto(from, to) {
      if (to < 0 || to >= draft.photos.length) return;
      const [photo] = draft.photos.splice(from, 1);
      draft.photos.splice(to, 0, photo);
    }

    function handleClick(event) {
      const tab = event.target.closest('[data-editor-tab]');
      if (tab) {
        state.tab = tab.dataset.editorTab;
        return paint();
      }
      if (event.target.closest('[data-save]')) return save();
      if (event.target.closest('[data-discard]')) return renderProductEditor(view, productId);
      const action = V.productActions.run(event, draft, movePhoto);
      if (!action) return undefined;
      state.dirty = true;
      return paint();
    }

    view.oninput = handleInput;
    view.onchange = handleInput;
    view.onclick = handleClick;
    V.productActions.bindPhotoDrag(view, draft, movePhoto, () => { state.dirty = true; paint(); });
    window.onbeforeunload = () => (state.dirty ? 'Há alterações não salvas.' : undefined);
    paint();
  }

  V.renderProductEditor = renderProductEditor;
}(window));
