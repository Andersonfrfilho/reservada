// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const GROUP_EVENTS = 'Eventos';
  const EVENT_CTA = 'Falar sobre meu evento';
  const SEDE_EYEBROW = 'Evento na Sede';
  const SEDE_PHOTOS = ['sede', 'aerial', 'poolFire', 'pergola', 'lakeFountain', 'volley', 'sunset'];
  const item = (icon, label, tip) => ({ icon, label, tip });

  function buildEvent(details) {
    return { kind: 'event', group: GROUP_EVENTS, amenities: [], included: [], rules: [], schedule: [], ctaLabel: EVENT_CTA, photos: SEDE_PHOTOS, ...details };
  }

  const eventOffers = [
    buildEvent({
      id: 'evento-semana', capacity: 60, title: 'Evento de dia de semana', eyebrow: SEDE_EYEBROW,
      summary: 'De segunda a quinta, para até 60 convidados, à tarde e noite ou de dia com charrete e mini animais.',
      pills: [item('users', 'Até 60', 'Até 60 convidados'), item('calendar', 'Seg a qui', 'Seg a qui: eventos de segunda a quinta'), item('clock', '13h–23h ou 8h–18h', 'Das 13h às 23h, ou das 8h às 18h com charrete e mini animais'), item('car', '15 vagas', '15 vagas de estacionamento')],
      prices: [{ label: 'Pacote', value: 'R$ 5.000', note: 'por evento' }],
      amenities: [item('users', 'Até 60 convidados'), item('car', '15 vagas de estacionamento')],
      included: [item('compass', 'Charrete e mini animais (no horário das 8h às 18h)')],
      schedule: [item('calendar', 'Segunda a quinta'), item('clock', 'Das 13h às 23h'), item('sun', 'Ou das 8h às 18h, com charrete e mini animais')],
      photos: ['pony', 'pergola', 'goat', 'sede', 'aerial', 'lakeFountain', 'sunset']
    }),
    buildEvent({
      id: 'evento-fim-de-semana', capacity: 100, title: 'Evento de fim de semana', eyebrow: SEDE_EYEBROW,
      summary: 'Para até 100 convidados, com os 5 chalés para 20 hóspedes e equipe de recepção.',
      pills: [item('users', 'Até 100', 'Até 100 convidados'), item('home', '5 chalés · 20 hóspedes', 'Os 5 chalés inclusos, para 20 hóspedes'), item('handshake', 'Gerente + 2 manobristas', 'Gerente e 2 manobristas no dia do evento'), item('car', '30 vagas', '30 vagas de estacionamento')],
      prices: [{ label: 'Pacote', value: 'R$ 21.000', note: 'por evento' }],
      amenities: [item('users', 'Até 100 convidados'), item('car', '30 vagas de estacionamento')],
      included: [item('home', 'Os 5 chalés, para 20 hóspedes'), item('handshake', 'Gerente e 2 manobristas')],
      photos: ['poolFire', 'aerial', 'sede', 'pergola', 'lakeFountain', 'volley', 'sunset']
    }),
    buildEvent({
      id: 'evento-master', capacity: 200, title: 'Evento Master', eyebrow: SEDE_EYEBROW,
      summary: 'O maior pacote: até 200 convidados, com SPA de dia de noiva.',
      pills: [item('users', 'Até 200', 'Até 200 convidados'), item('sparkles', 'SPA dia de noiva', 'SPA de dia de noiva incluso'), item('car', '70 vagas', '70 vagas de estacionamento')],
      prices: [{ label: 'Pacote', value: 'R$ 28.000', note: 'por evento' }],
      amenities: [item('users', 'Até 200 convidados'), item('car', '70 vagas de estacionamento')],
      included: [item('sparkles', 'SPA de dia de noiva')],
      photos: ['lakeFountain', 'sunset', 'sede', 'aerial', 'poolFire', 'pergola', 'volley']
    }),
    buildEvent({
      id: 'festa-casa-da-roca', capacity: 60, title: 'Festa na Casa da Roça', eyebrow: 'Festa na Casa da Roça',
      summary: 'Festa para até 60 convidados na Casa da Roça.',
      pills: [item('users', 'Até 60', 'Até 60 convidados'), item('home', 'Casa da Roça', 'A festa acontece na Casa da Roça'), item('calendar', 'Seg a dom', 'Seg a qui R$ 2.500 · sex a dom R$ 3.800')],
      prices: [{ label: 'Segunda a quinta', value: 'R$ 2.500', note: 'por festa' }, { label: 'Sexta a domingo', value: 'R$ 3.800', note: 'por festa' }],
      amenities: [item('users', 'Até 60 convidados')],
      schedule: [item('calendar', 'Segunda a quinta: R$ 2.500'), item('calendar', 'Sexta a domingo: R$ 3.800')],
      photos: ['casa', 'trail', 'lakeDeck', 'pergola', 'aerial']
    })
  ];

  function findPrice(productId) {
    return V.formatBRL(V.panelModules.SERVICE_PRODUCTS.find((product) => product.id === productId).price);
  }

  function buildRestaurant() {
    return {
      id: 'restaurante', kind: 'restaurant', capacity: 0, group: 'Restaurante', title: 'Restaurante do sítio', eyebrow: 'Restaurante',
      summary: 'Comida mineira no fogão a lenha, com queijos e embutidos artesanais. Aberto a visitantes.',
      pills: [item('flame', 'Fogão a lenha'), item('utensils', 'Almoço sex a dom'), item('music', 'Música ao vivo sáb'), item('users', 'Aberto a visitantes')],
      prices: [
        { label: 'Almoço no fogão a lenha', value: findPrice('lunch'), note: 'por pessoa' },
        { label: 'Jantar de sábado', value: findPrice('dinner'), note: 'por pessoa' },
        { label: 'Café colonial (visitante)', value: findPrice('tea'), note: 'por pessoa' }
      ],
      amenities: [item('flame', 'Fogão a lenha e panelas de barro'), item('leaf', 'Horta e pomar do sítio'), item('users', 'Aberto a visitantes')],
      included: [],
      rules: [],
      schedule: [item('utensils', 'Almoço sexta a domingo, 11h30–15h30'), item('music', 'Jantar com música ao vivo aos sábados')],
      photos: ['hall', 'woodStove', 'veranda', 'hallSecond', 'clayPots', 'kitchen', 'cheese', 'sausages'],
      ctaLabel: 'Reservar mesa'
    };
  }

  V.eventOffers = eventOffers;
  V.restaurantOffer = buildRestaurant();
}(window));
