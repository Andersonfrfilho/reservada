// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { embedUrlOf, parseMapsLink } from './chatMapCard';

describe('the place the robot sends as a Maps link', () => {
  test('the link of the robot gives the point, with or without the escaped ampersand', () => {
    expect(parseMapsLink('https://www.google.com/maps/search/?api=1&query=-20.5116335,-47.1197191')).toEqual({ latitude: -20.5116335, longitude: -47.1197191 });
    expect(parseMapsLink('https://www.google.com/maps/search/?api=1&amp;query=-20.5,-47.1')).toEqual({ latitude: -20.5, longitude: -47.1 });
  });
  test('another link is left alone', () => {
    expect(parseMapsLink('https://staging.sitiodaveinha.com.br/cardapio')).toBeUndefined();
  });
  test('the keyless embed of the point, in the visitor language', () => {
    expect(embedUrlOf({ latitude: -20.5, longitude: -47.1, locale: 'pt-BR' })).toBe('https://maps.google.com/maps?q=-20.5%2C-47.1&z=15&hl=pt-BR&output=embed');
  });
});
