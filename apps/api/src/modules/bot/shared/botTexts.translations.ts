// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { TRANSLATED_SITE_LOCALES, type TranslatedSiteLocale } from '@/shared/i18n/siteLocales';

import { BOT_LABELS, BOT_LABEL_KEYS } from './botLabels.constant';
import { BOT_TEXTS_EN } from './botTexts.en';
import { BOT_TEXTS_ES } from './botTexts.es';
import type { BotTextKey } from './botTexts.constant';
import { BOT_TEXTS_ZH_CN } from './botTexts.zhCn';
import type { BotTextTranslations } from './botTexts.types';

const SENTENCES: Readonly<Record<TranslatedSiteLocale, BotTextTranslations>> = { en: BOT_TEXTS_EN, es: BOT_TEXTS_ES, 'zh-CN': BOT_TEXTS_ZH_CN };

// The default body of a robot text in a translated language: its sentence, or its button label.
export const BOT_TEXT_TRANSLATIONS: Readonly<Record<TranslatedSiteLocale, Readonly<Record<BotTextKey, string>>>> = Object.fromEntries(
  TRANSLATED_SITE_LOCALES.map((locale) => [locale, {
    ...SENTENCES[locale], ...Object.fromEntries(BOT_LABEL_KEYS.map((key) => [key, BOT_LABELS[key][locale]])),
  }]),
) as Record<TranslatedSiteLocale, Record<BotTextKey, string>>;
