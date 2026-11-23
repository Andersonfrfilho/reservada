// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const ILLUSTRATIVE = 'Foto ilustrativa';
  const SITE = 'No sítio';
  const SEDE = 'Na Sede';
  const RESTAURANT = 'Restaurante';

  const PHOTOS = {
    casa: { src: 'casa', alt: 'Casa da Roça', label: ILLUSTRATIVE },
    chale1: { src: 'chale1', alt: 'Chalé 1', label: ILLUSTRATIVE },
    chale2: { src: 'chale2', alt: 'Chalé 2', label: ILLUSTRATIVE },
    chale3: { src: 'chale3', alt: 'Chalé 3', label: ILLUSTRATIVE },
    chale4: { src: 'chale4', alt: 'Chalé 4', label: ILLUSTRATIVE },
    chale5: { src: 'chale5', alt: 'Chalé 5', label: ILLUSTRATIVE },
    eventos: { src: 'eventos', alt: 'Mesa de festa montada ao ar livre', label: ILLUSTRATIVE },
    aerial: { src: 'vista-aerea', alt: 'Vista aérea do sítio', label: SITE },
    sede: { src: 'casa-sede', alt: 'Casa sede', label: SEDE },
    poolSunset: { src: 'piscina-natural-por-do-sol', alt: 'Piscina natural ao pôr do sol', label: SEDE },
    poolFire: { src: 'piscina-natural-fogueira', alt: 'Piscina natural com fogueira', label: SEDE },
    sauna: { src: 'sauna-barril', alt: 'Sauna em barril no deck', label: SEDE },
    saunaInside: { src: 'sauna-interior', alt: 'Interior da sauna em barril', label: SEDE },
    hotTub: { src: 'ofuro', alt: 'Ofurô de madeira no deck', label: SEDE },
    lakeDeck: { src: 'lago-deck', alt: 'Lago com deck de madeira', label: SITE },
    lakeFountain: { src: 'lago-chafariz', alt: 'Lago com chafariz', label: SITE },
    trail: { src: 'trilha-mata', alt: 'Trilha na mata', label: SITE },
    pergola: { src: 'pergolado-jardim', alt: 'Jardim com pergolado e caminho de pedras', label: SITE },
    volley: { src: 'quadra-volei', alt: 'Quadra de vôlei de areia', label: SITE },
    pony: { src: 'ponei', alt: 'Pônei no pasto', label: SITE },
    goat: { src: 'cabra', alt: 'Cabra no cercado', label: SITE },
    sunset: { src: 'fim-de-tarde-lago-campo', alt: 'Fim de tarde sobre o lago e o campo', label: SITE },
    hall: { src: 'restaurante-salao-mesas', alt: 'Salão com mesas de madeira postas', label: RESTAURANT },
    hallSecond: { src: 'restaurante-salao-mesas-2', alt: 'Salão com mesas e plantas', label: RESTAURANT },
    veranda: { src: 'restaurante-varanda-vista', alt: 'Salão envidraçado com vista para o campo', label: RESTAURANT },
    woodStove: { src: 'restaurante-fogao-a-lenha', alt: 'Fogão a lenha com panelas de barro', label: RESTAURANT },
    clayPots: { src: 'restaurante-panelas-de-barro', alt: 'Panelas de barro', label: RESTAURANT },
    kitchen: { src: 'restaurante-cozinha', alt: 'Cozinha com fogão a lenha', label: RESTAURANT },
    cheese: { src: 'queijo-artesanal', alt: 'Queijo artesanal', label: RESTAURANT },
    sausages: { src: 'embutidos-artesanais', alt: 'Embutidos artesanais', label: RESTAURANT }
  };

  function resolvePhoto(photoId) {
    const photo = PHOTOS[photoId];
    return { src: `assets/photos/${photo.src}.webp`, alt: photo.alt, label: photo.label, caption: `${photo.label} · ${photo.alt}` };
  }

  V.resolvePhoto = resolvePhoto;
  V.PHOTO_LABEL_ILLUSTRATIVE = ILLUSTRATIVE;
}(window));
