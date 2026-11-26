// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ShowcaseData, ShowcaseMenuItem, ShowcasePackage } from '../api/types';
import type { Offer, OfferItem, OfferPhoto, OfferPrice } from './offer.types';
import {
  FARM_EVENT_PHOTOS, HOUSE_PHOTOS, LODGING_PHOTOS, PHOTO_LABEL, RESTAURANT_PHOTOS, SEDE_EVENT_PHOTOS, SPA_PHOTOS,
} from './offerPhotos.constant';

export const RESTAURANT_OFFER_ID = 'restaurante';
const RESTAURANT_PRICE_SECTIONS = ['Banquete', 'Pratos'];
const ON_REQUEST = 'Sob consulta';

const item = (icon: string, label: string, tip?: string): OfferItem => (tip === undefined ? { icon, label } : { icon, label, tip });

const wholeReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const exactReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBrl(priceCents: number): string {
  return (priceCents % 100 === 0 ? wholeReais : exactReais).format(priceCents / 100);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parseCapacity(capacity: string): number {
  const digits = /\d+/.exec(capacity);
  return digits === null ? 0 : Number(digits[0]);
}

function textOf(pack: ShowcasePackage): string {
  return `${pack.name} ${pack.includes}`.toLowerCase();
}

function fallbackPhotos(pack: ShowcasePackage): readonly OfferPhoto[] {
  const text = textOf(pack);
  if (text.includes('casa da roça')) return HOUSE_PHOTOS;
  if (pack.category === 'lodging') return LODGING_PHOTOS;
  if (text.includes('charrete') || text.includes('animais')) return FARM_EVENT_PHOTOS;
  if (text.includes('spa')) return [...SEDE_EVENT_PHOTOS.slice(0, 2), ...SPA_PHOTOS];
  return SEDE_EVENT_PHOTOS;
}

function photosOf(pack: ShowcasePackage): readonly OfferPhoto[] {
  const fallback = fallbackPhotos(pack);
  if (pack.photoUrl === null) return fallback;
  const common = fallback.filter((photo) => photo.label !== PHOTO_LABEL.ILLUSTRATIVE);
  return [{ src: pack.photoUrl, alt: pack.name, label: PHOTO_LABEL.CATALOG }, ...common];
}

function eyebrowOf(pack: ShowcasePackage): string {
  const text = textOf(pack);
  if (pack.category === 'lodging') return textOf(pack).startsWith('chalé') ? 'Chalé' : pack.name.toLowerCase().includes('casa') ? 'Casa inteira' : 'Hospedagem';
  if (text.includes('sede')) return 'Evento na Sede';
  if (text.includes('casa da roça')) return 'Evento na Casa da Roça';
  return 'Evento';
}

function isPerNight(pack: ShowcasePackage): boolean {
  return pack.category === 'lodging' && pack.priceCents !== null && pack.priceNote.toLowerCase().includes('noite');
}

function priceOf(pack: ShowcasePackage): OfferPrice {
  const fallbackNote = pack.category === 'lodging' ? 'por estadia' : 'por evento';
  return {
    label: isPerNight(pack) ? 'Diária' : 'Pacote',
    value: pack.priceCents === null ? ON_REQUEST : formatBrl(pack.priceCents),
    note: pack.priceNote.trim() === '' ? fallbackNote : pack.priceNote,
  };
}

function amenityTags(pack: ShowcasePackage): readonly string[] {
  return pack.amenities.split(',').map((tag) => tag.trim()).filter(Boolean);
}

function packageToOffer(pack: ShowcasePackage): Offer {
  const capacity = parseCapacity(pack.capacity);
  const capacityLabel = capitalize(pack.capacity.trim());
  const schedule = pack.priceNote.trim() === '' ? [] : [item('clock', capitalize(pack.priceNote.trim()))];
  const tags = amenityTags(pack).map((tag) => item('check-circle', tag));
  const pills = [
    ...(capacity > 0 ? [item('users', `Até ${capacity}`, capacityLabel)] : []),
    ...tags,
    ...schedule.map((entry) => item('calendar', entry.label)),
  ];
  return {
    id: pack.id,
    kind: pack.category,
    packageCategory: pack.category,
    title: pack.name,
    eyebrow: eyebrowOf(pack),
    summary: pack.description.trim() === '' ? pack.includes : pack.description,
    capacity,
    isPerNight: isPerNight(pack),
    pills,
    prices: [priceOf(pack)],
    priceCents: pack.priceCents ?? undefined,
    amenities: [...(capacity > 0 ? [item('users', capacityLabel)] : []), ...tags],
    included: pack.includes.trim() === '' ? [] : [item('sparkles', pack.includes.trim())],
    schedule,
    rules: pack.notes.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => item('shield', line)),
    photos: photosOf(pack),
  };
}

function restaurantPrices(data: ShowcaseData): OfferPrice[] {
  const priced = RESTAURANT_PRICE_SECTIONS.flatMap((name) => {
    const section = data.menu.sections.find((candidate) => candidate.name === name);
    return (section?.items ?? []).map((dish: ShowcaseMenuItem) => ({ label: dish.name, value: formatBrl(dish.priceCents), note: name.toLowerCase() }));
  });
  return priced.length > 0 ? priced : [{ label: 'Cardápio', value: ON_REQUEST, note: 'no restaurante' }];
}

function restaurantOffer(data: ShowcaseData): Offer {
  const dishPhotos = data.menu.sections.flatMap((section) => section.items)
    .filter((dish) => dish.photoUrl !== null)
    .map((dish) => ({ src: dish.photoUrl ?? '', alt: dish.name, label: PHOTO_LABEL.RESTAURANT }));
  return {
    id: RESTAURANT_OFFER_ID, kind: 'restaurant', packageCategory: undefined, title: 'Restaurante do sítio', eyebrow: 'Restaurante',
    summary: 'Comida mineira no fogão a lenha, com queijos e embutidos artesanais. Aberto a visitantes.',
    capacity: 0,
    isPerNight: false,
    pills: [item('flame', 'Fogão a lenha'), item('utensils', 'Almoço sex a dom'), item('music', 'Música ao vivo sáb'), item('users', 'Aberto a visitantes')],
    prices: restaurantPrices(data),
    priceCents: undefined,
    amenities: [item('flame', 'Fogão a lenha e panelas de barro'), item('leaf', 'Horta e pomar do sítio'), item('users', 'Aberto a visitantes')],
    included: [],
    schedule: [item('utensils', 'Almoço sexta a domingo, 11h30–15h30'), item('music', 'Jantar com música ao vivo aos sábados')],
    rules: [],
    photos: [...RESTAURANT_PHOTOS, ...dishPhotos],
  };
}

export type ShowcaseOffers = {
  readonly lodging: readonly Offer[];
  readonly event: readonly Offer[];
  readonly restaurant: Offer;
  readonly all: readonly Offer[];
};

export function buildOffers(data: ShowcaseData): ShowcaseOffers {
  const lodging = data.packages.filter((pack) => pack.category === 'lodging').map(packageToOffer);
  const event = data.packages.filter((pack) => pack.category === 'event').map(packageToOffer);
  const restaurant = restaurantOffer(data);
  return { lodging, event, restaurant, all: [...lodging, ...event, restaurant] };
}
