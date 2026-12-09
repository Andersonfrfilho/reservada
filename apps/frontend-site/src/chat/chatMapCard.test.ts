// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { embedUrlOf, parseMapsLink } from './chatMapCard';

const LATITUDE = 1.25;
const LONGITUDE = 2.5;
const link = (separator: string): string => `https://www.google.com/maps/search/?api=1${separator}query=${LATITUDE},${LONGITUDE}`;

describe('the place the robot sends as a Maps link', () => {
  test('the link of the robot gives the point, with or without the escaped ampersand', () => {
    expect(parseMapsLink(link('&'))).toEqual({ latitude: LATITUDE, longitude: LONGITUDE });
    expect(parseMapsLink(link('&amp;'))).toEqual({ latitude: LATITUDE, longitude: LONGITUDE });
  });
  test('another link is left alone', () => {
    expect(parseMapsLink('https://staging.sitiodaveinha.com.br/cardapio')).toBeUndefined();
  });
  test('the keyless embed of the point, in the visitor language', () => {
    expect(embedUrlOf({ latitude: LATITUDE, longitude: LONGITUDE, locale: 'pt-BR' })).toBe('https://maps.google.com/maps?q=1.25%2C2.5&z=15&hl=pt-BR&output=embed');
  });
});
