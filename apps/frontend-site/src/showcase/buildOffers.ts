// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ShowcaseData, ShowcaseMenuItem, ShowcasePackage, SiteRestaurant } from '../api/types';
import { describeSchedule, describeWeekdays, describeWeekendStay, lowestPriceCents } from '../../../api/src/shared/booking/packageBookingRules';
import type { Offer, OfferItem, OfferPhoto, OfferPrice } from './offer.types';
import { PHOTO_LABEL } from './offerPhotos.constant';

export const RESTAURANT_OFFER_ID = 'restaurante';
const RESTAURANT_PRICE_SECTIONS = ['Banquete', 'Pratos'];
const ON_REQUEST = 'Sob consulta';
const CLOCK_PATTERN = /\d\s?h/;
const WEEKDAY_WORD_PATTERN = /segunda|terça|quarta|quinta|sexta|sábado|domingo/gi;
const PARKING_PATTERN = /estacionamento/i;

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
  const main = pack.photoUrl === null ? [] : [{ src: pack.photoUrl, alt: pack.name, label: PHOTO_LABEL.CATALOG }];
  const gallery = [...new Set((pack.details?.content.gallery ?? []).filter((url) => url !== '' && url !== pack.photoUrl))]
    .map((src, index) => ({ src, alt: `${pack.name} — foto ${index + 2}`, label: PHOTO_LABEL.CATALOG }));
  return [...main, ...gallery];
}

function weekdayWords(text: string): string[] {
  return (text.toLowerCase().match(WEEKDAY_WORD_PATTERN) ?? []);
}

// A note that only restates days the schedule already names ("Fim de semana, sexta a domingo") is dropped.
function isRepeatedSchedule(params: { readonly note: string; readonly shown: readonly string[] }): boolean {
  const words = weekdayWords(params.note);
  if (words.length === 0) return false;
  const shownWords = new Set(params.shown.flatMap(weekdayWords));
  return words.every((word) => shownWords.has(word));
}

function eyebrowOf(pack: ShowcasePackage): string {
  const tagLabel = pack.details?.content.tagLabel?.trim() ?? '';
  if (tagLabel !== '') return tagLabel;
  if (pack.category !== 'lodging') return 'Evento';
  if (textOf(pack).startsWith('chalé')) return 'Chalé';
  return pack.name.toLowerCase().includes('casa') ? 'Casa inteira' : 'Hospedagem';
}

function isPerNight(pack: ShowcasePackage): boolean {
  return pack.category === 'lodging' && pack.priceCents !== null && pack.priceNote.toLowerCase().includes('noite');
}

// Profiles or weekday bands that all cost the same are one price, not a list of identical options.
function uniformPriceCents(pack: ShowcasePackage): number | undefined {
  const pricing = pack.details?.pricing;
  const prices = pricing?.mode === 'profile' ? pricing.profiles.map((profile) => profile.priceCents)
    : pricing?.mode === 'weekday' ? pricing.weekdayPrices.map((band) => band.priceCents) : [];
  const [first] = prices;
  return first !== undefined && prices.every((price) => price === first) ? first : undefined;
}

// Prices that change by occupancy profile or by weekday: one row each, the lowest shown on the cards as "a partir de".
function variantPrices(pack: ShowcasePackage): OfferPrice[] {
  const pricing = pack.details?.pricing;
  const unit = pack.category === 'lodging' ? 'por estadia' : 'por evento';
  if (uniformPriceCents(pack) !== undefined) return [];
  if (pricing?.mode === 'profile') return pricing.profiles.map((profile) => ({ label: profile.label, value: formatBrl(profile.priceCents), note: pack.priceNote.trim() || unit }));
  if (pricing?.mode === 'weekday') {
    const perDay = pack.category === 'lodging' ? 'a diária' : 'por dia';
    return pricing.weekdayPrices.map((band) => ({ label: band.label || capitalize(describeWeekdays(band.weekdays)), value: formatBrl(band.priceCents), note: perDay }));
  }
  return [];
}

function scheduleItems(pack: ShowcasePackage): OfferItem[] {
  const booking = pack.details?.booking;
  if (!booking) return [];
  const schedule = (pack.category === 'lodging' ? describeWeekendStay(booking) : '') || describeSchedule({ rules: booking, kind: pack.category });
  const isFixedWeekend = booking.startWeekdays.length === 1 && (booking.nights !== null || booking.eventDays !== null);
  const days = booking.startWeekdays.length > 0 && booking.startWeekdays.length < 7 && !isFixedWeekend
    ? [item('calendar', `${pack.category === 'lodging' ? 'Entrada' : 'Disponível'}: ${describeWeekdays(booking.startWeekdays)}`)] : [];
  return [
    ...(schedule === '' ? [] : [item('clock', schedule)]),
    ...days,
  ];
}

function priceOf(pack: ShowcasePackage): OfferPrice {
  const priceCents = uniformPriceCents(pack) ?? pack.priceCents;
  const fallbackNote = pack.category === 'lodging' ? 'por estadia' : 'por evento';
  return {
    label: isPerNight(pack) ? 'Diária' : 'Pacote',
    value: priceCents === null ? ON_REQUEST : formatBrl(priceCents),
    note: pack.priceNote.trim() === '' ? fallbackNote : pack.priceNote,
  };
}

function amenityTags(pack: ShowcasePackage): readonly string[] {
  return pack.amenities.split(',').map((tag) => tag.trim()).filter(Boolean);
}

function parkingAmenity(params: { readonly pack: ShowcasePackage; readonly shown: readonly OfferItem[] }): OfferItem[] {
  const spots = params.pack.details?.booking.parkingSpots ?? null;
  if (spots === null || params.shown.some((entry) => PARKING_PATTERN.test(entry.label))) return [];
  return [item('car', `Estacionamento para ${spots} carros`)];
}

function packageToOffer(pack: ShowcasePackage): Offer {
  const details = pack.details;
  const capacity = details?.booking.maxGuests ?? parseCapacity(pack.capacity);
  const capacityLabel = pack.capacity.trim() === '' ? `Até ${capacity} pessoas` : capitalize(pack.capacity.trim());
  const ruleSchedule = scheduleItems(pack);
  // A price note that already spells out the hours ("sexta 10h a domingo 18h") would repeat the schedule drawn from the rules.
  const isNoteRepeatingSchedule = ruleSchedule.length > 0 && CLOCK_PATTERN.test(pack.priceNote);
  const note = pack.priceNote.trim();
  const isNoteDuplicated = isNoteRepeatingSchedule || isRepeatedSchedule({ note, shown: ruleSchedule.map((entry) => entry.label) });
  const schedule = [...ruleSchedule, ...(note === '' || isNoteDuplicated ? [] : [item('clock', capitalize(note))])];
  const tags = amenityTags(pack).map((tag) => item('check-circle', tag));
  const richAmenities = (details?.content.amenities ?? []).map((amenity) => item(amenity.icon, amenity.label));
  const highlights = (details?.content.highlights ?? []).map((amenity) => item(amenity.icon, amenity.label));
  const pills = [
    ...(capacity > 0 ? [item('users', `Até ${capacity}`, capacityLabel)] : []),
    ...(ruleSchedule[0] ? [item('calendar', ruleSchedule[0].label)] : []),
    ...(highlights.length > 0 ? highlights : richAmenities.slice(0, 3)),
    ...tags,
    ...schedule.slice(ruleSchedule.length).map((entry) => item('calendar', entry.label)),
  ];
  const variants = variantPrices(pack);
  const lowest = details ? lowestPriceCents({ pricing: details.pricing, basePriceCents: pack.priceCents }) : pack.priceCents;
  const notes = (details?.content.notes ?? []).map((note): OfferItem => ({ ...item('shield', note.title === '' ? note.text : `${note.title}: ${note.text}`), ...(note.title === '' ? {} : { topic: note.title }) }));
  return {
    id: pack.id,
    kind: pack.category,
    packageCategory: pack.category,
    title: pack.name,
    eyebrow: eyebrowOf(pack),
    summary: pack.description.trim() === '' ? pack.includes : pack.description,
    capacity,
    isPerNight: isPerNight(pack) && variants.length === 0,
    pills,
    prices: variants.length > 0 ? variants : [priceOf(pack)],
    priceCents: lowest ?? undefined,
    amenities: [...(capacity > 0 ? [item('users', capacityLabel)] : []), ...richAmenities, ...tags, ...parkingAmenity({ pack, shown: [...richAmenities, ...tags] })],
    // The itemized inclusions replace the free summary text (kept for the bot's card), so nothing shows twice.
    included: (details?.content.inclusions.length ?? 0) > 0
      ? (details?.content.inclusions ?? []).map((inclusion) => item('sparkles', inclusion))
      : pack.includes.trim() === '' ? [] : [item('sparkles', pack.includes.trim())],
    schedule,
    rules: [...notes, ...pack.notes.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => item('shield', line))],
    photos: photosOf(pack),
    ...(details ? { details } : {}),
    holdsCheckoutDay: pack.holdsCheckoutDay ?? false,
  };
}

function restaurantPrices(data: ShowcaseData): OfferPrice[] {
  const priced = RESTAURANT_PRICE_SECTIONS.flatMap((name) => {
    const section = data.menu.sections.find((candidate) => candidate.name === name);
    return (section?.items ?? []).map((dish: ShowcaseMenuItem) => ({ label: dish.name, value: formatBrl(dish.priceCents), note: name.toLowerCase() }));
  });
  return priced.length > 0 ? priced : [{ label: 'Cardápio', value: ON_REQUEST, note: 'no restaurante' }];
}

type BuildOffersParams = { readonly data: ShowcaseData; readonly restaurant: SiteRestaurant; readonly sitePhotos: readonly string[]; readonly restaurantPhotos?: readonly string[] };

const OPEN_TO_VISITORS = 'Aberto a visitantes';

function restaurantOffer({ data, restaurant, sitePhotos, restaurantPhotos = [] }: BuildOffersParams): Offer {
  const visitors = restaurant.openToVisitors ? [item('users', OPEN_TO_VISITORS)] : [];
  const dishPhotos = data.menu.sections.flatMap((section) => section.items)
    .filter((dish) => dish.photoUrl !== null)
    .map((dish) => ({ src: dish.photoUrl ?? '', alt: dish.name, label: PHOTO_LABEL.RESTAURANT }));
  const photos = dishPhotos.length > 0 ? dishPhotos : (restaurantPhotos.length > 0 ? restaurantPhotos : sitePhotos).map((src, index) => ({ src, alt: `Foto ${index + 1}`, label: PHOTO_LABEL.GALLERY }));
  const menuSections = data.menu.sections.filter((section) => section.items.length > 0)
    .map((section) => ({ name: capitalize(section.name.trim()), items: section.items.map(({ id, name, description, priceCents, photoUrl, accompaniments }) => ({ id, name, description, priceCents, photoUrl, accompaniments: accompaniments ?? '' })) }));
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

export function buildOffers({ data, restaurant, sitePhotos, restaurantPhotos }: BuildOffersParams): ShowcaseOffers {
  const lodging = data.packages.filter((pack) => pack.category === 'lodging').map(packageToOffer);
  const event = data.packages.filter((pack) => pack.category === 'event').map(packageToOffer);
  const restaurantOfferResult = restaurantOffer({ data, restaurant, sitePhotos, ...(restaurantPhotos ? { restaurantPhotos } : {}) });
  return { lodging, event, restaurant: restaurantOfferResult, all: [...lodging, ...event, restaurantOfferResult] };
}
