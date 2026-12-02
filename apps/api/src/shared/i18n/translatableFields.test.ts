// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { applyTranslation, listTranslatableFields, sanitizeTranslatedFields } from './translatableFields';

const PACKAGE = {
  id: 'p1', name: 'Chalé', description: 'Vista para a serra', priceCents: 50000, priceNote: '', capacity: 'até 4 pessoas',
  details: { content: { tagLabel: '', amenities: [{ icon: 'wifi', label: 'Wi-Fi' }, { icon: 'bath', label: 'Banheira' }], inclusions: ['Café', 'Lenha'], notes: [] }, pricing: { weekdayPrices: [], profiles: [] } },
};

describe('translatable fields', () => {
  it('lists the filled texts with their Portuguese source', () => {
    const paths = listTranslatableFields({ entityType: 'package', source: PACKAGE }).map((field) => field.path);
    expect(paths).toEqual(['name', 'description', 'capacity', 'details.content.amenities.0.label', 'details.content.amenities.1.label', 'details.content.inclusions.0', 'details.content.inclusions.1']);
  });

  it('applies translations per field and keeps Portuguese where missing', () => {
    const translated = applyTranslation({ entityType: 'package', entity: PACKAGE, fields: { name: 'Chalet', 'details.content.amenities.1.label': 'Bathtub', 'details.content.inclusions.0': 'Breakfast' } });
    expect(translated.name).toBe('Chalet');
    expect(translated.description).toBe('Vista para a serra');
    expect(translated.details.content.amenities.map((item) => item.label)).toEqual(['Wi-Fi', 'Bathtub']);
    expect(translated.details.content.inclusions).toEqual(['Breakfast', 'Lenha']);
    expect(PACKAGE.name).toBe('Chalé');
  });

  it('never overrides non-text values, empty sources or unknown paths', () => {
    const translated = applyTranslation({ entityType: 'package', entity: PACKAGE, fields: { priceCents: '1', priceNote: 'per night', id: 'x', name: '  ' } });
    expect(translated).toEqual(PACKAGE);
  });

  it('applies whole lists for list fields', () => {
    const site = { restaurant: { hours: ['Sáb 12h-16h'], title: 'Restaurante' } };
    expect(applyTranslation({ entityType: 'site', entity: site, fields: { 'restaurant.hours': ['Sat 12pm-4pm'] } }).restaurant.hours).toEqual(['Sat 12pm-4pm']);
  });

  it('sanitizes stored fields to known text paths', () => {
    expect(sanitizeTranslatedFields({ entityType: 'site', fields: { tagline: ' Hi ', 'values.2.title': 'Care', 'brand.logoUrl': 'x', 'restaurant.hours': ['A', ''], about: 'x', 'values.x.title': 'n' } }))
      .toEqual({ tagline: 'Hi', 'values.2.title': 'Care', 'restaurant.hours': ['A'] });
  });
});
