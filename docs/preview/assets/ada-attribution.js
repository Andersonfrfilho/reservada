// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Ada attribution footer shared by every screen ("Atribuição no rodapé do produto" branding rule).
(function () {
  'use strict';

  const ADA_WEBSITE_URL = 'https://adatechnology.com.br';
  const ADA_MARK_SOURCE = new URL('icons/ada-technology.png', document.currentScript.src).href;
  const PLATFORM_NAME = 'Reservada';
  const CLIENT_NAME = 'Sítio da Véinha';

  function adaLinkHtml() {
    return `<a href="${ADA_WEBSITE_URL}" target="_blank" rel="noreferrer">Ada Technology</a>`;
  }

  function linesHtml(variant, year) {
    if (variant === 'white-label') {
      return `<span>© ${year} ${CLIENT_NAME}. Todos os direitos reservados.</span><span>Plataforma ${PLATFORM_NAME} — uma solução ${adaLinkHtml()}</span>`;
    }
    return `<span>© ${year} ${adaLinkHtml()} — ${PLATFORM_NAME}. Todos os direitos reservados.</span>`;
  }

  function renderAttribution(node) {
    const year = new Date().getFullYear();
    node.classList.add('ada-attribution');
    node.innerHTML = `<img class="ada-attribution-mark" src="${ADA_MARK_SOURCE}" alt="" aria-hidden="true" width="96" height="86"><span class="ada-attribution-text">${linesHtml(node.dataset.variant, year)}</span>`;
  }

  document.querySelectorAll('[data-ada-attribution]').forEach(renderAttribution);
  if (window.Veinha) window.Veinha.renderAdaAttribution = renderAttribution;
}());
