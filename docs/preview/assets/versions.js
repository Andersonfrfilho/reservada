// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Commercial versions shown in the prototype and the screens/features each one includes.
(function (global) {
  'use strict';

  const V = global.Veinha || (global.Veinha = {});
  const VERSIONS = [
    { id: 'v1', label: 'V1 — Vitrine', listPrice: null, price: 'R$ 6.499', listMonthly: null, monthly: 'R$ 149/mês', isSpecial: false, term: '2 a 3 semanas', items: ['Site atual renovado', 'Catálogo de hospedagens e espaços por link'], start: 'produtos.html' },
    { id: 'v2', label: 'V2 — Vitrine + robô e painel', listPrice: 'R$ 14.500', price: 'R$ 13.999', listMonthly: 'R$ 690/mês', monthly: 'R$ 679/mês', isSpecial: true, term: '4 a 6 semanas', items: ['Tudo da V1', 'Robô no WhatsApp oficial', 'Painel de conversas da equipe'], start: 'whatsapp.html' },
    { id: 'v3', label: 'V3 — Eventos 1', listPrice: null, price: 'R$ 29.999', listMonthly: 'R$ 690/mês', monthly: 'R$ 679/mês', isSpecial: true, term: '7 a 8 semanas', items: ['Site novo de eventos', 'Robô no WhatsApp e chat no site', 'Conta do cliente e painel da equipe'], start: 'eventos.html#site' },
    { id: 'v4', label: 'V4 — Eventos 2', listPrice: 'R$ 44.500', price: 'R$ 43.499', listMonthly: 'R$ 990/mês', monthly: 'R$ 969/mês', isSpecial: true, term: '10 a 12 semanas', items: ['Tudo da V3', 'Postagem única no site e nas redes', 'Funil de eventos'], start: 'eventos.html#postagem' },
    { id: 'v5', label: 'V5 — Eventos 3', listPrice: 'R$ 53.000', price: 'R$ 51.999', listMonthly: 'R$ 1.190/mês', monthly: 'R$ 1.169/mês', isSpecial: true, term: '12 a 14 semanas', items: ['Tudo da V4', 'Visualização do evento com IA', 'Presença nos portais de casamento e eventos'], start: 'eventos.html#ia' },
    { id: 'v6', label: 'V6 — Reservas A', listPrice: 'R$ 7.800', price: 'R$ 7.499', listMonthly: 'R$ 690/mês', monthly: 'R$ 679/mês', isSpecial: true, term: '8 a 10 semanas', items: ['Robô no WhatsApp', 'Painel de conversas', 'Usuários da equipe'], start: 'whatsapp.html' },
    { id: 'v7', label: 'V7 — Reservas B', listPrice: 'R$ 24.400', price: 'R$ 23.999', listMonthly: 'R$ 1.290/mês', monthly: 'R$ 1.269/mês', isSpecial: true, term: '8 a 10 semanas', items: ['Tudo da V6', 'Agenda única e pré-reserva com pagamento', 'Catálogo com disponibilidade e painel do dono'], start: 'painel.html#agenda' },
    { id: 'v8', label: 'V8 — Reservas C', listPrice: 'R$ 34.400', price: 'R$ 33.499', listMonthly: 'R$ 1.690/mês', monthly: 'R$ 1.659/mês', isSpecial: true, term: '8 a 10 semanas', items: ['Tudo da V7', 'Agenda sincronizada com Booking e Airbnb', 'Nota fiscal de serviço'], start: 'painel.html#whatsapp' }
  ];
  const ALL = VERSIONS.map((version) => version.id);
  const OPTIONAL = [];
  // Feature → versions that include it. An empty list means it is sold apart from every version.
  const FEATURES = {
    catalog: ['v1', 'v2', 'v3', 'v4', 'v5', 'v7', 'v8'],
    site: ['v7', 'v8'],
    whatsapp: ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'],
    account: ['v3', 'v4', 'v5'],
    eventsSite: ['v3', 'v4', 'v5'],
    publishing: ['v4', 'v5'],
    pipeline: ['v4', 'v5'],
    visualizer: ['v5'],
    overview: ['v3', 'v4', 'v5', 'v7', 'v8'],
    conversations: ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'],
    users: ['v3', 'v4', 'v5', 'v6', 'v7', 'v8'],
    settings: ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'],
    agenda: ['v7', 'v8'],
    bookings: ['v7', 'v8'],
    products: ['v7', 'v8'],
    housekeeping: OPTIONAL,
    inventory: OPTIONAL,
    purchases: OPTIONAL,
    counter: OPTIONAL
  };
  // Where each feature shows up in the prototype menus and cards.
  const SELECTORS = {
    catalog: 'a.card[href^="produtos.html"], a.card[href^="detalhe.html"]',
    site: 'a.card[href^="landing.html"]',
    whatsapp: 'a.card[href^="whatsapp.html"]',
    account: 'a.card[href^="conta.html"]',
    eventsSite: '[data-ev-tab="site"], a.card[href^="eventos.html"]',
    publishing: '[data-ev-tab="postagem"]',
    pipeline: '[data-ev-tab="leads"]',
    visualizer: '[data-ev-tab="ia"]',
    overview: '.sidebar-nav [data-view="overview"], a.card[href="painel.html"]',
    conversations: '.sidebar-nav [data-view="conversations"]',
    users: '.sidebar-nav [data-view="users"]',
    settings: '.sidebar-nav [data-view="whatsapp"], a.card[href="painel.html#whatsapp"]',
    agenda: '.sidebar-nav [data-view="agenda"]',
    bookings: '.sidebar-nav [data-view="bookings"]',
    products: '.sidebar-nav [data-view="products"]',
    housekeeping: '.sidebar-nav [data-view="housekeeping"], a.card[href="painel.html#housekeeping"]',
    inventory: '.sidebar-nav [data-view="inventory"]',
    purchases: '.sidebar-nav [data-view="purchases"]',
    counter: '.sidebar-nav [data-view="counter"]'
  };

  function findVersion(id) {
    return VERSIONS.find((version) => version.id === id);
  }

  function firstVersionWith(feature) {
    return FEATURES[feature].map(findVersion)[0];
  }

  V.versions = { VERSIONS, ALL, FEATURES, SELECTORS, findVersion, firstVersionWith };
}(window));
