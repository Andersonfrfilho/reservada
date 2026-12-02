// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { detectMessageLanguage, isLanguageMenuRequest, parseLanguageChoice, parseLanguageReplyId } from './detectMessageLanguage';

describe('detectMessageLanguage', () => {
  test.each([
    ['Hello, I would like to book a room for two nights', 'en'],
    ['hi', 'en'],
    ['Good morning! Do you have availability for December?', 'en'],
    ['Hola, quisiera reservar una habitación para tres personas', 'es'],
    ['buenas tardes', 'es'],
    ['¿Cuánto cuesta?', 'es'],
    ['你好，我想预订房间', 'zh-CN'],
    ['您好', 'zh-CN'],
    ['Olá, quero reservar uma pousada para dezembro', 'pt-BR'],
    ['oi', 'pt-BR'],
    ['bom dia, tudo bem?', 'pt-BR'],
  ] as const)('%s → %s', (text, expected) => {
    expect(detectMessageLanguage(text)).toBe(expected);
  });

  test.each(['12/12', '4', '', 'ok', 'reservar', 'para'])('no signal in "%s"', (text) => {
    expect(detectMessageLanguage(text)).toBeUndefined();
  });
});

describe('parseLanguageChoice', () => {
  test.each([
    ['English', 'en'], ['english', 'en'], ['Inglês', 'en'], ['Español', 'es'], ['espanol', 'es'], ['中文', 'zh-CN'], ['Chinese', 'zh-CN'],
    ['Português', 'pt-BR'], ['portugues', 'pt-BR'], [' PORTUGUÊS! ', 'pt-BR'],
  ] as const)('%s → %s', (text, expected) => {
    expect(parseLanguageChoice(text)).toBe(expected);
  });

  test('a sentence that mentions a language is not a switch', () => {
    expect(parseLanguageChoice('do you speak english?')).toBeUndefined();
    expect(parseLanguageChoice('quero em português por favor')).toBeUndefined();
  });
});

describe('isLanguageMenuRequest', () => {
  test.each(['Language', 'idioma', 'Idiomas', 'Language / Idioma', '语言'])('%s asks for the language list', (text) => {
    expect(isLanguageMenuRequest(text)).toBe(true);
  });
  test('other text does not', () => {
    expect(isLanguageMenuRequest('menu')).toBe(false);
  });
});

describe('parseLanguageReplyId', () => {
  test('reads the list row id', () => {
    expect(parseLanguageReplyId('language_zh-CN')).toBe('zh-CN');
    expect(parseLanguageReplyId('language_fr')).toBeUndefined();
    expect(parseLanguageReplyId(undefined)).toBeUndefined();
  });
});
