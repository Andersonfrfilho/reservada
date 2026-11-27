// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { OfferMenuSection } from '../showcase/offer.types';
import { filterMenuSections, toSectionAnchor } from './menuSearch';

const dish = (id: string, name: string, description = ''): OfferMenuSection['items'][number] => ({ id, name, description, priceCents: 1000, photoUrl: null });
const sections: OfferMenuSection[] = [
  { name: 'Pratos', items: [dish('1', 'Frango com Quiabo', 'Servido com angu'), dish('2', 'Feijão Tropeiro')] },
  { name: 'Sobremesas', items: [dish('3', 'Doce de Leite', 'Caseiro, com queijo')] },
];

describe('filterMenuSections', () => {
  test('an empty query keeps everything', () => {
    expect(filterMenuSections({ sections, query: '  ' })).toEqual(sections);
  });

  test('matches name or description, ignoring accents and case, and every word must match', () => {
    expect(filterMenuSections({ sections, query: 'feijao' }).map((section) => section.items.map((item) => item.id))).toEqual([['2']]);
    expect(filterMenuSections({ sections, query: 'QUEIJO doce' }).map((section) => section.name)).toEqual(['Sobremesas']);
    expect(filterMenuSections({ sections, query: 'angu quiabo' }).flatMap((section) => section.items.map((item) => item.id))).toEqual(['1']);
  });

  test('sections without matches drop out and no match returns nothing', () => {
    expect(filterMenuSections({ sections, query: 'doce' }).map((section) => section.name)).toEqual(['Sobremesas']);
    expect(filterMenuSections({ sections, query: 'pizza' })).toEqual([]);
  });
});

describe('toSectionAnchor', () => {
  test('is a safe, accent-free id', () => {
    expect(toSectionAnchor('Cafés e Bebidas Quentes')).toBe('secao-cafes-e-bebidas-quentes');
    expect(toSectionAnchor('Sucos, Caldos e Águas')).toBe('secao-sucos-caldos-e-aguas');
  });
});
