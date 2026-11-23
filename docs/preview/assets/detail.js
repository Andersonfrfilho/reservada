// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  const esc = V.escapeHtml;
  const MOSAIC_SIZE = 5;
  const STAY_KEYS = ['entrada', 'saida', 'adultos', 'criancas'];
  const BACK_LINKS = { house: 'landing.html#hospedagem', chalet: 'landing.html#hospedagem', event: 'landing.html#eventos', restaurant: 'landing.html#restaurante', experience: 'produtos.html?tipo=experiencias' };
  const SECTION_TITLES = [
    ['amenities', 'O que tem', 'check-circle'],
    ['included', 'Incluso', 'sparkles'],
    ['schedule', 'Horários', 'clock'],
    ['rules', 'Regras e condições', 'shield']
  ];

  function galleryHtml(offer) {
    const photos = offer.photos.map(V.resolvePhoto);
    const buttons = photos.map((photo, index) => `<button type="button" class="mosaic-item" data-gallery-item data-caption="${esc(photo.caption)}" aria-label="Abrir foto ${index + 1}: ${esc(photo.alt)}"><img src="${photo.src}" alt="${esc(photo.alt)}" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"><span class="mosaic-label ${photo.label === V.PHOTO_LABEL_ILLUSTRATIVE ? 'is-illustrative' : (photo.label === 'Restaurante' ? '' : 'is-common')}">${esc(photo.label)}</span></button>`).join('');
    const more = photos.length > MOSAIC_SIZE ? `<button type="button" class="btn btn-light mosaic-more" data-open-all>${V.icon('camera')}<span>Ver as ${photos.length} fotos</span></button>` : '';
    return `<div class="mosaic" id="detailGallery">${buttons}${more}</div><p class="mosaic-note">${V.icon('camera')}<span>Fotos marcadas “Na Sede” ou “No sítio” mostram áreas comuns, não a unidade.</span></p>`;
  }

  function listSection(offer, [key, title, icon]) {
    const entries = offer[key];
    if (!entries.length) return '';
    const items = entries.map((entry) => `<li>${V.icon(entry.icon)}<span>${esc(entry.label)}</span></li>`).join('');
    return `<section class="detail-card" data-reveal><h2>${V.icon(icon)}${title}</h2><ul class="detail-list">${items}</ul></section>`;
  }

  function readStayQuery() {
    const current = new URLSearchParams(window.location.search);
    const stay = new URLSearchParams();
    STAY_KEYS.filter((key) => current.has(key)).forEach((key) => stay.set(key, current.get(key)));
    return stay.toString();
  }

  function backLabel(offer) {
    if (catalogReferrer()) return 'Voltar aos produtos';
    return readStayQuery() && offer.bookUnitId ? 'Voltar à disponibilidade' : 'Voltar';
  }

  function primaryCtaHref(offer) {
    if (!offer.bookUnitId) return 'landing.html?chat=1';
    const stay = readStayQuery();
    return `landing.html?unidade=${encodeURIComponent(offer.bookUnitId)}${stay ? `&${stay}` : ''}#disponibilidade`;
  }

  function backHref(offer) {
    const fromCatalog = catalogReferrer();
    if (fromCatalog) return fromCatalog;
    const stay = readStayQuery();
    return offer.bookUnitId && stay ? `landing.html?${stay}#disponibilidade` : BACK_LINKS[offer.kind];
  }

  function bookingHtml(offer) {
    const prices = offer.prices.map((price) => `<li><span>${esc(price.label)}<small>${esc(price.note)}</small></span><strong>${esc(price.value)}</strong></li>`).join('');
    const primary = offer.bookUnitId ? `<a class="btn btn-primary" href="${primaryCtaHref(offer)}">${V.icon('calendar')}<span>Ver datas e reservar</span></a>` : V.primaryActionButtonHtml(offer);
    const quote = offer.kind === 'house' ? `<button type="button" class="btn btn-ghost" data-request-quote="${offer.id}">${V.icon('edit')}<span>Outras datas: pedir orçamento</span></button>` : '';
    const contract = offer.kind === 'event' ? `<p class="portal-note">${V.icon('clock')}<span>${esc(V.EVENT_CONTRACT_NOTE)}</span></p>` : '';
    return `<aside class="booking-box" aria-label="Valores e reserva"><ul class="price-list">${prices}</ul><div class="booking-actions">${primary}${V.whatsappAltHtml()}</div>${quote}${contract}<p class="booking-hint">Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.</p>${V.paymentInfoHtml('compact')}${V.distanceWidgetHtml()}</aside>`;
  }

  function relatedOffers(offer) {
    const type = V.catalogTypeOf(offer);
    return V.allOffers().filter((other) => other.id !== offer.id && V.catalogTypeOf(other) === type);
  }

  function catalogReferrer() {
    try {
      const referrer = new URL(document.referrer);
      return referrer.origin === window.location.origin && referrer.pathname.endsWith('/produtos.html') ? `produtos.html${referrer.search}` : '';
    } catch (error) {
      return '';
    }
  }

  function headerHtml(offer) {
    return `<a class="detail-back" href="${backHref(offer)}">${V.icon('arrow-left')}<span>${backLabel(offer)}</span></a><span class="offer-eyebrow">${esc(offer.eyebrow)}</span><h1>${esc(offer.title)}</h1><p class="detail-summary">${esc(offer.summary)}</p><ul class="pill-list">${V.pillsHtml(offer.pills)}</ul>`;
  }

  function renderOffer(root, offer) {
    document.title = `${offer.title} — Sítio da Véinha`;
    const sections = SECTION_TITLES.map((section) => listSection(offer, section)).join('');
    root.innerHTML = `<div class="detail-head">${headerHtml(offer)}</div>${galleryHtml(offer)}<div class="detail-layout"><div class="detail-main">${sections}</div>${bookingHtml(offer)}</div>`;
    const related = relatedOffers(offer);
    if (related.length) {
      const section = document.createElement('section');
      section.className = 'detail-related';
      section.innerHTML = '<h2>Outras opções</h2><div class="offer-grid"></div>';
      related.forEach((other) => section.querySelector('.offer-grid').append(V.renderOfferCard(other, 'compact')));
      root.append(section);
    }
    const gallery = V.initGallery(root.querySelector('#detailGallery'));
    root.querySelector('[data-open-all]')?.addEventListener('click', (event) => gallery.openAt(0, event.currentTarget));
    V.observeReveals(root);
  }

  function renderMissing(root) {
    root.innerHTML = `<div class="detail-head"><h1>Não encontramos essa opção</h1><p class="detail-summary">O link pode estar incompleto.</p><a class="btn btn-primary" href="landing.html#hospedagem">${V.icon('arrow-left')}<span>Ver hospedagens</span></a></div>`;
  }

  document.querySelectorAll('[data-year]').forEach((node) => { node.textContent = new Date().getFullYear(); });
  const root = document.getElementById('detail');
  const offer = V.findOffer(new URLSearchParams(window.location.search).get('id') ?? '');
  if (offer) renderOffer(root, offer);
  else renderMissing(root);
}());
