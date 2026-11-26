// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { OfferPhoto } from './offer.types';

// Prototype photos (docs/preview/assets/offer-photos.js), used only while the catalog item has no photo of its own.
export const PHOTO_LABEL = { ILLUSTRATIVE: 'Foto ilustrativa', SITE: 'No sítio', SEDE: 'Na Sede', RESTAURANT: 'Restaurante', CATALOG: 'Foto' } as const;

const photo = (file: string, alt: string, label: string): OfferPhoto => ({ src: `${import.meta.env.BASE_URL}photos/${file}.webp`, alt, label });

export const PHOTOS = {
  house: photo('casa', 'Casa da Roça', PHOTO_LABEL.ILLUSTRATIVE),
  aerial: photo('vista-aerea', 'Vista aérea do sítio', PHOTO_LABEL.SITE),
  sede: photo('casa-sede', 'Casa sede', PHOTO_LABEL.SEDE),
  poolSunset: photo('piscina-natural-por-do-sol', 'Piscina natural ao pôr do sol', PHOTO_LABEL.SEDE),
  poolFire: photo('piscina-natural-fogueira', 'Piscina natural com fogueira', PHOTO_LABEL.SEDE),
  sauna: photo('sauna-barril', 'Sauna em barril no deck', PHOTO_LABEL.SEDE),
  saunaInside: photo('sauna-interior', 'Interior da sauna em barril', PHOTO_LABEL.SEDE),
  hotTub: photo('ofuro', 'Ofurô de madeira no deck', PHOTO_LABEL.SEDE),
  lakeDeck: photo('lago-deck', 'Lago com deck de madeira', PHOTO_LABEL.SITE),
  lakeFountain: photo('lago-chafariz', 'Lago com chafariz', PHOTO_LABEL.SITE),
  trail: photo('trilha-mata', 'Trilha na mata', PHOTO_LABEL.SITE),
  pergola: photo('pergolado-jardim', 'Jardim com pergolado e caminho de pedras', PHOTO_LABEL.SITE),
  volley: photo('quadra-volei', 'Quadra de vôlei de areia', PHOTO_LABEL.SITE),
  pony: photo('ponei', 'Pônei no pasto', PHOTO_LABEL.SITE),
  goat: photo('cabra', 'Cabra no cercado', PHOTO_LABEL.SITE),
  sunset: photo('fim-de-tarde-lago-campo', 'Fim de tarde sobre o lago e o campo', PHOTO_LABEL.SITE),
  hall: photo('restaurante-salao-mesas', 'Salão com mesas de madeira postas', PHOTO_LABEL.RESTAURANT),
  hallSecond: photo('restaurante-salao-mesas-2', 'Salão com mesas e plantas', PHOTO_LABEL.RESTAURANT),
  veranda: photo('restaurante-varanda-vista', 'Salão envidraçado com vista para o campo', PHOTO_LABEL.RESTAURANT),
  woodStove: photo('restaurante-fogao-a-lenha', 'Fogão a lenha com panelas de barro', PHOTO_LABEL.RESTAURANT),
  clayPots: photo('restaurante-panelas-de-barro', 'Panelas de barro', PHOTO_LABEL.RESTAURANT),
  kitchen: photo('restaurante-cozinha', 'Cozinha com fogão a lenha', PHOTO_LABEL.RESTAURANT),
  cheese: photo('queijo-artesanal', 'Queijo artesanal', PHOTO_LABEL.RESTAURANT),
  sausages: photo('embutidos-artesanais', 'Embutidos artesanais', PHOTO_LABEL.RESTAURANT),
} as const;

export const HOUSE_PHOTOS = [PHOTOS.house, PHOTOS.poolSunset, PHOTOS.sauna, PHOTOS.hotTub, PHOTOS.trail, PHOTOS.pony, PHOTOS.goat, PHOTOS.lakeDeck, PHOTOS.aerial];
export const SEDE_EVENT_PHOTOS = [PHOTOS.sede, PHOTOS.aerial, PHOTOS.poolFire, PHOTOS.pergola, PHOTOS.lakeFountain, PHOTOS.volley, PHOTOS.sunset];
export const FARM_EVENT_PHOTOS = [PHOTOS.pony, PHOTOS.pergola, PHOTOS.goat, PHOTOS.sede, PHOTOS.aerial, PHOTOS.lakeFountain, PHOTOS.sunset];
export const SPA_PHOTOS = [PHOTOS.poolSunset, PHOTOS.sauna, PHOTOS.hotTub, PHOTOS.poolFire, PHOTOS.saunaInside];
export const RESTAURANT_PHOTOS = [PHOTOS.hall, PHOTOS.woodStove, PHOTOS.veranda, PHOTOS.hallSecond, PHOTOS.clayPots, PHOTOS.kitchen, PHOTOS.cheese, PHOTOS.sausages];
export const LODGING_PHOTOS = [PHOTOS.aerial, PHOTOS.trail, PHOTOS.lakeDeck, PHOTOS.pergola, PHOTOS.sunset, PHOTOS.pony];

export const GALLERY_PHOTOS: readonly OfferPhoto[] = [
  photo('fim-de-tarde-lago-campo', 'Fim de tarde sobre o lago e o campo do sítio', PHOTO_LABEL.SITE),
  photo('restaurante-fogao-a-lenha', 'Fogão a lenha do restaurante com panelas de barro', PHOTO_LABEL.RESTAURANT),
  photo('restaurante-varanda-vista', 'Salão envidraçado com mesas de madeira e vista para o campo', PHOTO_LABEL.RESTAURANT),
  photo('queijo-artesanal', 'Queijo artesanal servido no sítio', PHOTO_LABEL.RESTAURANT),
  photo('embutidos-artesanais', 'Embutidos artesanais do sítio', PHOTO_LABEL.RESTAURANT),
  photo('piscina-natural-fogueira', 'Piscina natural com fogueira acesa ao lado', PHOTO_LABEL.SEDE),
  photo('casa-sede', 'Casa sede do Sítio da Véinha', PHOTO_LABEL.SEDE),
];
