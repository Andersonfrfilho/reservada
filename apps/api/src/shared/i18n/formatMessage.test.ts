// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { formatMessage } from './formatMessage';
import { buildLocalePath, parseSiteLocale, splitLocalePath, suggestTranslatedLocale } from './siteLocales';

describe('formatMessage', () => {
  it('fills named values', () => {
    expect(formatMessage({ template: 'Olá, {name}!', locale: 'pt-BR', params: { name: 'Ana' } })).toBe('Olá, Ana!');
  });
  it('picks plural branches by locale, with exact matches first', () => {
    const template = '{count, plural, =0 {nenhuma noite} one {# noite} other {# noites}}';
    expect(formatMessage({ template, locale: 'pt-BR', params: { count: 0 } })).toBe('nenhuma noite');
    expect(formatMessage({ template, locale: 'pt-BR', params: { count: 1 } })).toBe('1 noite');
    expect(formatMessage({ template, locale: 'pt-BR', params: { count: 3 } })).toBe('3 noites');
    expect(formatMessage({ template: '{count, plural, other {# 晚}}', locale: 'zh-CN', params: { count: 2 } })).toBe('2 晚');
  });
  it('nests values inside plural and select branches', () => {
    const template = '{kind, select, adult {{count, plural, one {# adult} other {# adults}} for {name}} other {?}}';
    expect(formatMessage({ template, locale: 'en', params: { kind: 'adult', count: 2, name: 'Ana' } })).toBe('2 adults for Ana');
  });
  it('keeps unknown placeholders visible', () => {
    expect(formatMessage({ template: 'Oi {who}', locale: 'pt-BR' })).toBe('Oi {who}');
  });
});

describe('site locales', () => {
  it('splits and rebuilds locale paths', () => {
    expect(splitLocalePath('/en/produtos')).toEqual({ locale: 'en', path: '/produtos' });
    expect(splitLocalePath('/zh')).toEqual({ locale: 'zh-CN', path: '/' });
    expect(splitLocalePath('/entrada')).toEqual({ locale: 'pt-BR', path: '/entrada' });
    expect(buildLocalePath({ basePath: '/', locale: 'pt-BR', path: '/' })).toBe('/');
    expect(buildLocalePath({ basePath: '/', locale: 'es', path: '/' })).toBe('/es/');
    expect(buildLocalePath({ basePath: '/reservas', locale: 'zh-CN', path: '/cardapio' })).toBe('/reservas/zh/cardapio');
  });
  it('parses lang parameters and browser languages', () => {
    expect(parseSiteLocale('zh')).toBe('zh-CN');
    expect(parseSiteLocale('en-GB')).toBe('en');
    expect(parseSiteLocale('fr')).toBeUndefined();
    expect(suggestTranslatedLocale(['es-AR', 'en'])).toBe('es');
    expect(suggestTranslatedLocale(['pt-BR', 'en'])).toBeUndefined();
    expect(suggestTranslatedLocale(['fr', 'zh-TW'])).toBe('zh-CN');
  });
});
