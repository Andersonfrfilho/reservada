// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ShowcaseData, ShowcaseMenuItem, ShowcasePackage, SiteRestaurant } from '../api/types';
import type { Offer, OfferItem, OfferPhoto, OfferPrice } from './offer.types';
import { PHOTO_LABEL } from './offerPhotos.constant';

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

function photosOf(pack: ShowcasePackage): readonly OfferPhoto[] {
  return pack.photoUrl === null ? [] : [{ src: pack.photoUrl, alt: pack.name, label: PHOTO_LABEL.CATALOG }];
}

function eyebrowOf(pack: ShowcasePackage): string {
  if (pack.category !== 'lodging') return 'Evento';
  if (textOf(pack).startsWith('chalé')) return 'Chalé';
  return pack.name.toLowerCase().includes('casa') ? 'Casa inteira' : 'Hospedagem';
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

type BuildOffersParams = { readonly data: ShowcaseData; readonly restaurant: SiteRestaurant; readonly sitePhotos: readonly string[] };

const OPEN_TO_VISITORS = 'Aberto a visitantes';

function restaurantOffer({ data, restaurant, sitePhotos }: BuildOffersParams): Offer {
  const visitors = restaurant.openToVisitors ? [item('users', OPEN_TO_VISITORS)] : [];
  const dishPhotos = data.menu.sections.flatMap((section) => section.items)
    .filter((dish) => dish.photoUrl !== null)
    .map((dish) => ({ src: dish.photoUrl ?? '', alt: dish.name, label: PHOTO_LABEL.RESTAURANT }));
  const photos = dishPhotos.length > 0 ? dishPhotos : sitePhotos.map((src, index) => ({ src, alt: `Foto ${index + 1}`, label: PHOTO_LABEL.GALLERY }));
  const menuSections = data.menu.sections.filter((section) => section.items.length > 0)
    .map((section) => ({ name: capitalize(section.name.trim()), items: section.items.map(({ id, name, description, priceCents }) => ({ id, name, description, priceCents })) }));
  return {
    id: RESTAURANT_OFFER_ID, kind: 'restaurant', packageCategory: undefined, title: restaurant.title === '' ? 'Restaurante' : restaurant.title, eyebrow: 'Restaurante',
    summary: restaurant.summary === '' ? 'Veja o cardápio e reserve a sua mesa.' : restaurant.summary,
    capacity: 0,
    isPerNight: false,
    pills: [...restaurant.highlights.map((label) => item('check-circle', label)), ...visitors],
    prices: restaurantPrices(data),
    priceCents: undefined,
    amenities: [...restaurant.amenities.map((label) => item('check-circle', label)), ...visitors],
    included: [],
    schedule: restaurant.hours.map((label) => item('clock', label)),
    rules: [],
    photos,
    menuSections,
  };
}

export type ShowcaseOffers = {
  readonly lodging: readonly Offer[];
  readonly event: readonly Offer[];
  readonly restaurant: Offer;
  readonly all: readonly Offer[];
};

export function buildOffers({ data, restaurant, sitePhotos }: BuildOffersParams): ShowcaseOffers {
  const lodging = data.packages.filter((pack) => pack.category === 'lodging').map(packageToOffer);
  const event = data.packages.filter((pack) => pack.category === 'event').map(packageToOffer);
  const restaurantOfferResult = restaurantOffer({ data, restaurant, sitePhotos });
  return { lodging, event, restaurant: restaurantOfferResult, all: [...lodging, ...event, restaurantOfferResult] };
}
