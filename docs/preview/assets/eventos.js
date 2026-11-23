// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Router of the events demo: one screen per hash.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const VIEWS = { site: () => V.eventsSite.siteHtml(), postagem: () => V.eventsPanel.publishHtml(), ia: () => V.eventsPanel.visualizerHtml(), leads: () => V.eventsPanel.pipelineHtml() };
  const view = document.getElementById('evView');

  function show() {
    const id = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'site';
    view.innerHTML = VIEWS[id]();
    view.dataset.screen = id;
    document.querySelectorAll('[data-ev-tab]').forEach((tab) => {
      if (tab.dataset.evTab === id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    if (V.renderAdaAttribution) view.querySelectorAll('[data-ada-attribution]').forEach(V.renderAdaAttribution);
    window.scrollTo(0, 0);
  }

  view.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-toggle]');
    if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
    const palette = event.target.closest('[data-palette]');
    if (palette) {
      view.querySelectorAll('[data-palette]').forEach((item) => item.setAttribute('aria-pressed', String(item === palette)));
      view.querySelector('.ia-results').dataset.palette = palette.dataset.palette;
    }
  });
  window.addEventListener('hashchange', show);
  show();
}(window));
