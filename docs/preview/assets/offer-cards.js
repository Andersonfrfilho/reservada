// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const MAX_DOTS = 5;
  const MAX_CARD_PILLS = 4;

  function pillsHtml(pills) {
    return pills.map((pill) => `<li${pill.tip ? ` data-tip="${V.escapeHtml(pill.tip)}"` : ''}>${V.icon(pill.icon)}<span>${V.escapeHtml(pill.label)}</span></li>`).join('');
  }

  function detailHref(offer, stayQuery) {
    const id = `id=${encodeURIComponent(offer.id)}`;
    return `detalhe.html?${stayQuery ? `${id}&${stayQuery}` : id}`;
  }

  function slideHtml(photo, index, href) {
    const loading = index === 0 ? '' : ' loading="lazy"';
    return `<a class="carousel-slide" href="${href}" tabindex="${index === 0 ? '0' : '-1'}"><img src="${photo.src}" alt="${V.escapeHtml(photo.alt)}"${loading} decoding="async" width="600" height="400"><span class="media-flag ${photo.label === V.PHOTO_LABEL_ILLUSTRATIVE ? 'is-illustrative' : (photo.label === 'Restaurante' ? '' : 'is-common')}">${V.escapeHtml(photo.label)}</span></a>`;
  }

  function offerMediaHtml(offer, href) {
    const photos = offer.photos.map(V.resolvePhoto);
    const slides = photos.map((photo, index) => slideHtml(photo, index, href)).join('');
    const dots = Array.from({ length: Math.min(photos.length, MAX_DOTS) }, (_, index) => `<span${index === 0 ? ' class="is-active"' : ''}></span>`).join('');
    const label = V.escapeHtml(offer.title);
    return `<div class="card-carousel" data-carousel aria-roledescription="carrossel" aria-label="Fotos de ${label}"><div class="carousel-track" data-carousel-track>${slides}</div><span class="media-count" data-tip="Arraste a foto ou use as setas para ver as outras">${V.icon('camera')}<span data-carousel-count>1/${photos.length}</span></span><button type="button" class="carousel-nav is-prev" data-carousel-step="-1" aria-label="Foto anterior de ${label}" title="Foto anterior">${V.icon('chevron-left')}</button><button type="button" class="carousel-nav is-next" data-carousel-step="1" aria-label="Próxima foto de ${label}" title="Próxima foto">${V.icon('chevron-right')}</button><div class="carousel-dots" aria-hidden="true" data-tip="Posição da foto no carrossel">${dots}</div></div>`;
  }

  function priceHtml(offer) {
    const [main] = offer.prices;
    return `<p class="offer-price"><small>${V.escapeHtml(main.label)}</small><strong>${V.escapeHtml(main.value)}</strong><span>${V.escapeHtml(main.note)}</span></p>`;
  }

  function actionsHtml(offer) {
    return `${V.primaryActionButtonHtml(offer, 'btn-small')}<a class="btn btn-ghost btn-small" href="${detailHref(offer)}">${V.icon('arrow-right')}<span>Detalhes</span></a>${V.whatsappAltHtml()}`;
  }

  function renderOfferCard(offer, variant) {
    const card = document.createElement('article');
    card.className = `offer-card offer-card-${variant}`;
    card.setAttribute('data-reveal', '');
    const href = detailHref(offer);
    card.innerHTML = `${offerMediaHtml(offer, href)}<div class="offer-body"><span class="offer-eyebrow">${V.escapeHtml(offer.eyebrow)}</span><h3><a href="${href}">${V.escapeHtml(offer.title)}</a></h3><p class="offer-summary">${V.escapeHtml(offer.summary)}</p><ul class="pill-list">${pillsHtml(offer.pills.slice(0, MAX_CARD_PILLS))}</ul><div class="offer-foot">${priceHtml(offer)}<div class="offer-actions">${actionsHtml(offer)}</div></div></div>`;
    return card;
  }

  function handleCardAction(event) {
    const eventButton = event.target.closest('[data-book-event]');
    if (eventButton) return V.openEventBooking({ offerId: eventButton.dataset.bookEvent || undefined });
    const quoteButton = event.target.closest('[data-request-quote]');
    if (quoteButton) return V.openQuoteRequest({ offerId: quoteButton.dataset.requestQuote });
    const pick = event.target.closest('[data-pick-unit]');
    if (pick && V.pickUnit) return V.pickUnit(pick.dataset.pickUnit);
    if (pick) return window.location.assign(`landing.html?unidade=${encodeURIComponent(pick.dataset.pickUnit)}#disponibilidade`);
    if (!event.target.closest('[data-chat-open]')) return undefined;
    if (V.openChat) return V.openChat();
    return window.location.assign('landing.html?chat=1');
  }

  document.addEventListener('click', handleCardAction);

  V.pillsHtml = pillsHtml;
  V.MAX_CARD_PILLS = MAX_CARD_PILLS;
  V.offerDetailHref = detailHref;
  V.offerMediaHtml = offerMediaHtml;
  V.renderOfferCard = renderOfferCard;
}(window));
