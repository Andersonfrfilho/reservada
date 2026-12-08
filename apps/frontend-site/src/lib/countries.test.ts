import { describe, expect, test } from 'bun:test';

import { buildCountryOptions, countryNameOf } from './countries';

describe('countries', () => {
  test('names come in the language of the page', () => {
    expect(countryNameOf('DE', 'pt-BR')).toBe('Alemanha');
    expect(countryNameOf('DE', 'en')).toBe('Germany');
    expect(countryNameOf('DE', 'es')).toBe('Alemania');
    expect(countryNameOf('DE', 'zh-CN')).toBe('德国');
  });

  test('Brazil is first, the rest follows the alphabet of the language, unknown codes are dropped', () => {
    const options = buildCountryOptions(['US', 'AR', 'BR', 'ZZZ', 'DE'], 'pt-BR', () => null);
    expect(options.map((option) => option.id)).toEqual(['BR', 'DE', 'AR', 'US']);
  });
});
