// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { TRANSLATED_SITE_LOCALES } from '@/shared/i18n/siteLocales';

import { BOT_LABELS, BOT_LABEL_KEYS } from './botLabels.constant';
import { BOT_TEXT_DEFINITIONS, BOT_TEXT_KEYS } from './botTexts.constant';
import { BOT_TEXT_TRANSLATIONS } from './botTexts.translations';

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;
const variablesOf = (body: string): string[] => [...body.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1] ?? '');
const LIST_ROW_LIMIT = 24;
const BUTTON_LIMIT = 20;
const BUTTON_LABELS_IN_LISTS = new Set(['label_proposal', 'label_talk_team']);

describe('robot text translations', () => {
  test.each(TRANSLATED_SITE_LOCALES)('%s has a non-empty text for every robot text', (locale) => {
    for (const key of BOT_TEXT_KEYS) expect(BOT_TEXT_TRANSLATIONS[locale][key]?.trim(), `${locale}/${key}`).toBeTruthy();
  });

  test.each(TRANSLATED_SITE_LOCALES)('%s only uses variables the Portuguese text declares or uses', (locale) => {
    for (const key of BOT_TEXT_KEYS) {
      const definition = BOT_TEXT_DEFINITIONS[key];
      const allowed = new Set([...variablesOf(definition.defaultBody), ...definition.placeholders.map((placeholder) => placeholder.replace(/[{}]/g, ''))]);
      const unknown = variablesOf(BOT_TEXT_TRANSLATIONS[locale][key]).filter((name) => !allowed.has(name));
      expect(unknown, `${locale}/${key}`).toEqual([]);
    }
  });

  test.each(TRANSLATED_SITE_LOCALES)('%s keeps the variables the Portuguese text needs to be useful (codes, names, links)', (locale) => {
    const required = ['orderItemName', 'orderCode', 'reservationCode', 'maskedName', 'maskedEmail', 'packageName', 'capacity', 'allowedDays', 'reason', 'newDates', 'reservationDates'];
    for (const key of BOT_TEXT_KEYS) {
      const portuguese = variablesOf(BOT_TEXT_DEFINITIONS[key].defaultBody).filter((name) => required.includes(name));
      const translated = variablesOf(BOT_TEXT_TRANSLATIONS[locale][key]);
      for (const name of portuguese) expect(translated, `${locale}/${key} lost {{${name}}}`).toContain(name);
    }
  });

  test('button and list labels fit WhatsApp in every language', () => {
    for (const key of BOT_LABEL_KEYS) {
      for (const locale of ['pt-BR', ...TRANSLATED_SITE_LOCALES] as const) {
        const length = Array.from(BOT_LABELS[key][locale]).length;
        const limit = BUTTON_LABELS_IN_LISTS.has(key) ? LIST_ROW_LIMIT : BUTTON_LIMIT;
        expect(length, `${locale}/${key}: ${BOT_LABELS[key][locale]}`).toBeLessThanOrEqual(limit);
      }
    }
  });

  test('menu and list-button texts that WhatsApp limits stay within 20 characters', () => {
    for (const locale of TRANSLATED_SITE_LOCALES) {
      expect(Array.from(BOT_TEXT_TRANSLATIONS[locale].menu_button).length).toBeLessThanOrEqual(BUTTON_LIMIT);
      expect(Array.from(BOT_TEXT_TRANSLATIONS[locale].language_button).length).toBeLessThanOrEqual(BUTTON_LIMIT);
      expect(Array.from(BOT_TEXT_TRANSLATIONS[locale].phone_activation_yes).length).toBeLessThanOrEqual(BUTTON_LIMIT);
      expect(Array.from(BOT_TEXT_TRANSLATIONS[locale].phone_activation_no).length).toBeLessThanOrEqual(BUTTON_LIMIT);
    }
  });
});
