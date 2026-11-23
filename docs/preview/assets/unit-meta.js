// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  const TAGS = {
    casa: [{ icon: 'users', label: 'Até 8' }, { icon: 'bed', label: 'Suíte japonesa' }, { icon: 'sun', label: 'Varanda para 12' }, { icon: 'flame', label: 'Fogão a lenha' }],
    chale1: [{ icon: 'users', label: 'Até 4' }, { icon: 'accessibility', label: 'Acessível' }],
    chale2: [{ icon: 'users', label: 'Até 2' }, { icon: 'bath', label: 'Banheira' }],
    chale3: [{ icon: 'users', label: 'Até 4' }, { icon: 'sun', label: 'Varanda com rede' }],
    chale4: [{ icon: 'users', label: 'Até 5' }, { icon: 'flame', label: 'Lareira' }],
    chale5: [{ icon: 'users', label: 'Até 2' }, { icon: 'trees', label: 'Deck na mata' }]
  };

  const STAY_TERMS = {
    house: {
      checkInHour: 10, checkOutHour: 18,
      checkInLabel: 'sexta, a partir das 10h', checkOutLabel: 'domingo, até as 18h',
      shortCheckIn: 'Entrada sex 10h', shortCheckOut: 'Saída dom 18h',
      highlight: { icon: 'bed', label: 'Traga roupa de cama e banho' },
      packingNote: 'Traga roupa de cama e banho: a casa fornece travesseiros com capa e cobertores.',
      arrivalNote: 'A Sede (piscina, sauna e ofurô) fica aberta para você das 8h às 18h.',
      summary: 'Entrada na sexta a partir das 10h e saída no domingo até as 18h. Roupa de cama e banho não estão inclusas: a casa fornece travesseiros com capa e cobertores.'
    },
    chalet: {
      checkInHour: 14, checkOutHour: 11,
      checkInLabel: 'a partir das 14h', checkOutLabel: 'até as 11h',
      shortCheckIn: 'Check-in 14h', shortCheckOut: 'Check-out 11h',
      highlight: { icon: 'coffee', label: 'Café colonial incluso' },
      packingNote: 'Roupa de cama e toalhas já estão por nossa conta.',
      arrivalNote: 'O café da manhã colonial é servido das 7h às 10h.',
      summary: 'Check-in a partir das 14h, check-out até as 11h, e o café da manhã colonial já está incluso.'
    }
  };

  function stayTermsFor(unitId) {
    return STAY_TERMS[V.findUnit(unitId).kind];
  }

  function unitPhoto(unitId) {
    return `assets/photos/${unitId}.webp`;
  }

  function unitPhotoAlt(unitId) {
    const unit = V.findUnit(unitId);
    if (!unit) return 'Hospedagem do Sítio da Véinha';
    return unit.kind === 'house' ? 'Casa da Roça do Sítio da Véinha, cercada de árvores' : `${unit.name}, chalé do Sítio da Véinha`;
  }

  function unitTags(unitId) {
    return TAGS[unitId] ?? [];
  }

  function unitTagsHtml(unitId) {
    return unitTags(unitId).map((tag) => `<li>${V.icon(tag.icon)}<span>${V.escapeHtml(tag.label)}</span></li>`).join('');
  }

  V.stayTermsFor = stayTermsFor;
  V.unitPhoto = unitPhoto;
  V.unitPhotoAlt = unitPhotoAlt;
  V.unitTagsHtml = unitTagsHtml;
}(window));
