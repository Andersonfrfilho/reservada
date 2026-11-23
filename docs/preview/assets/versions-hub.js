// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Hub with one card per commercial version.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => String(text).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

  function startHref(version) {
    const [path, hash] = version.start.split('#');
    return `${path}?v=${version.id}${hash ? `#${hash}` : ''}`;
  }

  function cardHtml(version) {
    const items = version.items.map((item) => `<li>${V.icon('check')}${esc(item)}</li>`).join('');
    return `<article class="version-card"><h3>${esc(version.label)}</h3><p class="version-price">${version.listPrice ? `<s class="version-list">${esc(version.listPrice)}</s> ` : ''}${esc(version.price)}<small> + ${version.listMonthly ? `<s class="version-list">${esc(version.listMonthly)}</s> ` : ''}${esc(version.monthly)}</small></p>${version.isSpecial ? '<p class="version-discount">Condição especial</p>' : ''}<p class="version-term">${V.icon('clock')}${esc(version.term)}</p><ul>${items}</ul><a class="btn btn-primary btn-small" href="${startHref(version)}">Ver esta versão${V.icon('arrow-right')}</a></article>`;
  }

  document.querySelectorAll('[data-versions]').forEach((grid) => {
    grid.innerHTML = grid.dataset.versions.split(' ').map((id) => cardHtml(V.versions.findVersion(id))).join('');
  });
}(window));
