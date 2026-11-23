// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const GROUP_EXPERIENCES = 'Experiências';
  const EXPERIENCE_EYEBROW = 'Experiência';
  const item = (icon, label, tip) => ({ icon, label, tip });

  function buildExperience(details) {
    return { kind: 'experience', group: GROUP_EXPERIENCES, eyebrow: EXPERIENCE_EYEBROW, capacity: 0, amenities: [], included: [], rules: [], schedule: [], ctaLabel: 'Falar com a gente', ...details };
  }

  V.experienceOffers = [
    buildExperience({
      id: 'charrete-mini-animais', title: 'Charrete e mini animais',
      summary: 'Passeio de charrete e interação com os mini animais do sítio, com agendamento.',
      pills: [item('compass', 'Passeio de charrete'), item('paw', 'Mini animais'), item('calendar', 'Com agendamento', 'Agende com a equipe antes')],
      prices: [{ label: 'Para hóspedes', value: 'Sob consulta', note: 'agende com a equipe' }],
      amenities: [item('compass', 'Passeio de charrete'), item('paw', 'Interação com os mini animais')],
      rules: [item('calendar', 'Com agendamento')],
      photos: ['pony', 'goat', 'pergola']
    }),
    buildExperience({
      id: 'trilhas-fontes', title: 'Trilhas e fontes de água',
      summary: 'Trilhas na mata e água de nascente, para caminhar sem pressa.',
      pills: [item('trees', 'Trilhas na mata'), item('droplet', 'Água de nascente')],
      prices: [{ label: 'Para hóspedes', value: 'Incluso', note: 'para hóspedes' }],
      amenities: [item('trees', 'Trilhas'), item('droplet', 'Água de nascente')],
      photos: ['trail', 'lakeDeck', 'aerial']
    }),
    buildExperience({
      id: 'piscina-sauna-ofuro', title: 'Piscina, sauna e ofurô', eyebrow: 'Na Sede',
      summary: 'Piscina natural, sauna em barril e ofurô na Sede, das 8h às 18h, para hóspedes.',
      pills: [item('droplet', 'Piscina natural'), item('flame', 'Sauna'), item('bath', 'Ofurô'), item('clock', '8h às 18h', 'Sede aberta aos hóspedes das 8h às 18h')],
      prices: [{ label: 'Para hóspedes', value: 'Incluso', note: 'das 8h às 18h' }],
      amenities: [item('droplet', 'Piscina natural'), item('flame', 'Sauna em barril'), item('bath', 'Ofurô')],
      schedule: [item('clock', 'Das 8h às 18h')],
      photos: ['poolSunset', 'sauna', 'hotTub', 'poolFire', 'saunaInside']
    })
  ];
}(window));
