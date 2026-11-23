// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const GROUP_LODGING = 'Hospedagem';
  const LODGING_CTA = 'Ver datas e reservar';
  const item = (icon, label, tip) => ({ icon, label, tip });

  const CHALET_FEATURES = {
    chale1: item('accessibility', 'Térreo e acessível, banheiro adaptado'),
    chale2: item('bath', 'Banheira com vista para o pomar'),
    chale3: item('sun', 'Dois ambientes e varanda com rede'),
    chale4: item('flame', 'Mezanino e lareira'),
    chale5: item('trees', 'Deck privativo de frente para a mata')
  };

  const CHALET_SHORT_FEATURES = {
    chale1: item('accessibility', 'Acessível', 'Térreo, com banheiro adaptado'),
    chale2: item('bath', 'Banheira', 'Banheira com vista para o pomar'),
    chale3: item('sun', 'Varanda com rede', 'Dois ambientes e varanda com rede'),
    chale4: item('flame', 'Lareira', 'Mezanino e lareira'),
    chale5: item('trees', 'Deck na mata', 'Deck privativo de frente para a mata')
  };

  const CHALET_COMMON = [item('shower', 'Banheiro com chuveiro'), item('fridge', 'Frigobar'), item('snowflake', 'Ar-condicionado ou ventilador')];
  const STAY_TERMS = [item('shield', 'Sinal de 30% por Pix'), item('moon', 'Sexta, sábado, feriado e véspera: +20%')];

  function buildHouse() {
    const house = V.findUnit('casa');
    return {
      id: 'casa', kind: 'house', capacity: house.capacity, group: GROUP_LODGING, title: house.name, eyebrow: 'Casa inteira',
      summary: 'Casa para até 8 hóspedes, com suíte temática japonesa, cozinha de fogão a lenha e varanda para 12 pessoas.',
      pills: [item('users', 'Até 8', 'Até 8 hóspedes · colchões extras sob pedido'), item('bed', 'Suíte japonesa', 'Suíte temática japonesa com banheiro privativo'), item('flame', 'Fogão a lenha', 'Cozinha completa com fogão a lenha'), item('wifi', 'Wi-Fi', 'Home office com Wi-Fi rápido'), item('paw', 'Pet friendly', 'Pets são bem-vindos na Casa da Roça'), item('car', '4 vagas', '4 vagas de estacionamento')],
      prices: [
        { label: 'Pacote fim de semana', value: 'R$ 4.500', note: 'sexta 10h → domingo 18h' },
        { label: 'Outros períodos', value: 'Sob consulta', note: 'peça um orçamento aqui no site' }
      ],
      amenities: [
        item('users', 'Até 8 hóspedes (colchões extras sob pedido)'), item('bed', 'Suíte temática japonesa com banheiro privativo'),
        item('bed', 'Quarto amplo com cama de casal'), item('home', 'Sala com sofá-cama'), item('shower', 'Banheiro social'),
        item('baby', 'Mezanino para crianças'), item('wifi', 'Home office com Wi-Fi rápido'), item('flame', 'Cozinha completa com fogão a lenha'),
        item('gamepad', 'Varanda para 12 pessoas, com jogos'), item('droplet', 'Água de nascente'), item('trees', 'Trilhas'),
        item('car', '4 vagas de estacionamento')
      ],
      included: [item('bed', 'Travesseiros com capa e cobertores'), item('sun', 'Acesso à Sede das 8h às 18h: piscina, sauna e ofurô')],
      rules: [
        item('x-circle', 'Roupa de cama e banho não inclusas'), item('wallet', 'Caução de R$ 800 a R$ 1.000'),
        item('paw', 'Pet friendly'), item('calendar', 'Charrete e mini animais com agendamento')
      ],
      schedule: [item('clock', 'Pacote fim de semana: entrada sexta 10h, saída domingo 18h'), item('sun', 'Sede aberta aos hóspedes das 8h às 18h')],
      photos: ['casa', 'poolSunset', 'sauna', 'hotTub', 'trail', 'pony', 'goat', 'lakeDeck', 'aerial'],
      bookUnitId: 'casa', ctaLabel: LODGING_CTA
    };
  }

  function buildChalet(unit) {
    return {
      id: unit.id, kind: 'chalet', capacity: unit.capacity, group: GROUP_LODGING, title: unit.name, eyebrow: 'Chalé', summary: unit.blurb,
      pills: [item('users', `Até ${unit.capacity}`, `Até ${unit.capacity} hóspedes`), CHALET_SHORT_FEATURES[unit.id], item('shower', 'Chuveiro', 'Banheiro com chuveiro'), item('fridge', 'Frigobar', 'Frigobar no chalé'), item('snowflake', 'Ar ou ventilador', 'Ar-condicionado ou ventilador')],
      prices: [{ label: 'Diária', value: V.formatBRL(unit.price), note: 'por noite · sex e sáb +20%' }],
      amenities: [item('users', `Até ${unit.capacity} hóspedes`), CHALET_FEATURES[unit.id], ...CHALET_COMMON],
      included: [item('coffee', 'Café colonial')],
      rules: [item('x-circle', 'Pet não permitido nos chalés'), ...STAY_TERMS],
      schedule: [item('key', 'Check-in a partir das 14h'), item('clock', 'Check-out até as 11h')],
      photos: [unit.id, 'aerial', 'trail', 'lakeDeck', 'pergola', 'sunset', 'pony'],
      bookUnitId: unit.id, ctaLabel: LODGING_CTA
    };
  }

  V.lodgingOffers = [buildHouse(), ...V.units.filter((unit) => unit.kind === 'chalet').map(buildChalet)];
}(window));
