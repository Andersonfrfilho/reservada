// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Editable draft of a catalog product and its price simulation.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const PRICE_MODELS = { night: 'Por noite', package: 'Pacote fixo', person: 'Por pessoa', event: 'Por evento', quote: 'Sob consulta' };
  const PHOTO_POOL = ['aerial', 'trail', 'lakeDeck', 'pergola', 'sunset', 'poolSunset', 'sauna', 'hotTub', 'pony', 'goat'];
  const AMENITY_OPTIONS = [['wifi', 'Wi-Fi'], ['paw', 'Pet friendly'], ['car', 'Estacionamento'], ['flame', 'Fogão a lenha'], ['snowflake', 'Ar-condicionado'], ['fridge', 'Frigobar'], ['bath', 'Banheira'], ['accessibility', 'Acessível'], ['coffee', 'Café colonial']];
  const WEEKEND_DAYS = [5, 6];

  function priceModelFor(product) {
    if (product.category === 'events') return 'event';
    if (product.id === 'casa') return 'package';
    if (product.category === 'lodging') return 'night';
    return product.unit.includes('pessoa') ? 'person' : 'package';
  }

  function photosFor(product, offer) {
    if (offer) return offer.photos.map((key) => ({ key, caption: V.resolvePhoto(key).alt, label: V.resolvePhoto(key).label }));
    return [];
  }

  function createDraft(product) {
    const offer = V.findOffer?.(product.id);
    const unit = V.findUnit(product.id);
    const isHouse = product.id === 'casa';
    return {
      id: product.id, isNew: false, name: product.name, category: product.category, summary: offer?.summary ?? product.detail ?? '', description: '',
      status: V.panelCatalog.isActive(product.id) ? 'active' : 'paused', order: 1, featured: isHouse,
      photos: photosFor(product, offer), capacity: unit?.capacity ?? offer?.capacity ?? product.capacity,
      beds: isHouse ? 3 : 1, baths: isHouse ? 2 : 1, parking: isHouse ? 4 : 1, pet: isHouse, accessible: product.id === 'chale1',
      amenities: (offer?.pills ?? []).map((pill) => ({ icon: pill.icon, label: pill.label })),
      priceModel: priceModelFor(product), price: product.price, packageDays: isHouse ? [5, 6, 0] : [], checkIn: isHouse ? '10:00' : '14:00', checkOut: isHouse ? '18:00' : '11:00',
      weekendSurcharge: 20, holidaySurcharge: true, seasons: [{ name: 'Réveillon', from: '2026-12-30', to: '2027-01-02', percent: 30 }],
      minNights: isHouse ? 2 : 1, deposit: 30, caution: isHouse ? 'R$ 800 a R$ 1.000' : '',
      blocked: new Set(), occupiedUnits: product.id === 'evento-fim-de-semana' ? V.units.filter((entry) => entry.kind === 'chalet').map((entry) => entry.id) : [],
      included: (offer?.included ?? []).map((entry) => entry.label), rules: (offer?.rules ?? []).map((entry) => entry.label), schedule: (offer?.schedule ?? []).map((entry) => entry.label), cancellation: 'inherit',
      dailyCapacity: product.capacity, openDays: product.openDays ?? [0, 1, 2, 3, 4, 5, 6], offer
    };
  }

  function emptyDraft() {
    return { ...createDraft({ id: 'novo', name: 'Novo produto', category: 'extras', price: 100, unit: 'por pessoa', capacity: 10, detail: '' }), isNew: true, status: 'paused', summary: '' };
  }

  function seasonPercent(draft, iso) {
    const season = draft.seasons.find((entry) => entry.from && entry.to && iso >= entry.from && iso <= entry.to);
    return season ? Number(season.percent) || 0 : 0;
  }

  function quote(draft, params) {
    const { checkInISO, nights, guests } = params;
    if (draft.priceModel === 'quote') return { total: null, lines: ['Sob consulta'] };
    if (draft.priceModel === 'package' || draft.priceModel === 'event') return { total: draft.price, lines: [`${PRICE_MODELS[draft.priceModel]}: ${V.formatBRL(draft.price)}`] };
    if (draft.priceModel === 'person') return { total: draft.price * guests, lines: [`${guests} × ${V.formatBRL(draft.price)}`] };
    let total = 0;
    const lines = [];
    for (let index = 0; index < nights; index += 1) {
      const date = V.addDays(V.parseISO(checkInISO), index);
      const iso = V.toISO(date);
      const extra = (WEEKEND_DAYS.includes(date.getDay()) || (draft.holidaySurcharge && V.findHoliday(date)) ? Number(draft.weekendSurcharge) : 0) + seasonPercent(draft, iso);
      const value = Math.round(draft.price * (1 + extra / 100));
      total += value;
      lines.push(`${V.formatWeekdayDate(date)}: ${V.formatBRL(value)}${extra ? ` (+${extra}%)` : ''}`);
    }
    return { total, lines };
  }

  function previewOffer(draft) {
    const base = draft.offer ?? { kind: 'experience', eyebrow: 'Produto', ctaLabel: 'Pedir orçamento' };
    const value = draft.priceModel === 'quote' ? 'Sob consulta' : V.formatBRL(Number(draft.price) || 0);
    const photos = draft.photos.length ? draft.photos.map((photo) => photo.key) : ['aerial'];
    return { ...base, id: draft.id, title: draft.name || 'Sem nome', summary: draft.summary, photos, pills: draft.amenities, prices: [{ label: PRICE_MODELS[draft.priceModel], value, note: draft.priceModel === 'package' ? `entrada ${draft.checkIn} · saída ${draft.checkOut}` : '' }] };
  }

  V.productDraft = { PRICE_MODELS, PHOTO_POOL, AMENITY_OPTIONS, createDraft, emptyDraft, quote, previewOffer };
}(window));
