// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const CATALOG_TYPES = [
    { id: 'hospedagem', label: 'Hospedagem', icon: 'bed', kinds: ['house', 'chalet'] },
    { id: 'eventos', label: 'Eventos', icon: 'party', kinds: ['event'] },
    { id: 'restaurante', label: 'Restaurante', icon: 'utensils', kinds: ['restaurant'] },
    { id: 'experiencias', label: 'Experiências', icon: 'compass', kinds: ['experience'] }
  ];

  function allOffers() {
    return [...V.lodgingOffers, ...V.eventOffers, V.restaurantOffer, ...V.experienceOffers];
  }

  function catalogTypeOf(offer) {
    return CATALOG_TYPES.find((type) => type.kinds.includes(offer.kind));
  }

  V.CATALOG_TYPES = CATALOG_TYPES;
  V.allOffers = allOffers;
  V.catalogTypeOf = catalogTypeOf;
  V.findOffer = (offerId) => allOffers().find((offer) => offer.id === offerId);
}(window));
