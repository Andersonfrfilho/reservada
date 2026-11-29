// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TranslatedSiteLocale } from '@/shared/i18n/siteLocales';

export type TranslateTextsParams = { readonly texts: readonly string[]; readonly target: TranslatedSiteLocale; readonly isMarkdown: boolean };

// Port for "Traduzir automaticamente": Portuguese in, the target language out, same order. Adapters (DeepL, Google, Anthropic)
// plug in here, configured by env; none is configured by default and the panel hides the button.
export type TranslationProvider = {
  readonly name: string;
  readonly translate: (params: TranslateTextsParams) => Promise<string[]>;
};

export const TRANSLATION_PROVIDER_NAMES = ['none', 'fake'] as const;
export type TranslationProviderName = (typeof TRANSLATION_PROVIDER_NAMES)[number];

// Deterministic stand-in for tests and demos (never in production): marks each text with the target language.
export function createFakeTranslationProvider(): TranslationProvider {
  return { name: 'fake', translate: async ({ texts, target }) => texts.map((text) => `[${target}] ${text}`) };
}

export function createTranslationProvider(name: TranslationProviderName): TranslationProvider | undefined {
  return name === 'fake' ? createFakeTranslationProvider() : undefined;
}
