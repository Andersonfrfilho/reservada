// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LANGUAGE_REPLY_PREFIX } from '@/shared/i18n/detectMessageLanguage';
import { LOCALE_NATIVE_NAMES, SITE_LOCALES } from '@/shared/i18n/siteLocales';

import { FLOW_KEY, NODE } from './botFlows.constant';
import { choiceNode, handoffNode, messageNode, type BotFlowGraph, type BotTexts, type ChoiceOption } from './flowNodes';

const CHANGED_TARGET = `flow:${FLOW_KEY.LANGUAGE_CHANGED}`;
const MENU_ENTRY = `flow:${FLOW_KEY.MENU_ENTRY}`;
// A language is always listed by its own name; "中文 (简体)" is shortened to what a button can carry.
const LANGUAGE_TITLES: Readonly<Record<(typeof SITE_LOCALES)[number], string>> = { ...LOCALE_NATIVE_NAMES, 'zh-CN': '中文' };

// "Language / Idioma" from the menu: the hook saves the tapped row's language before this graph routes, so the confirmation already speaks it.
export function buildLanguageFlow(texts: BotTexts): BotFlowGraph {
  const options: ChoiceOption[] = SITE_LOCALES.map((locale) => [`${LANGUAGE_REPLY_PREFIX}${locale}`, LANGUAGE_TITLES[locale]]);
  return {
    key: FLOW_KEY.LANGUAGE, label: 'Escolha do idioma', startNodeId: 'choose',
    nodes: {
      [NODE.HANDOFF]: handoffNode(texts),
      choose: choiceNode({
        id: 'choose', question: texts.language_prompt, listButtonLabel: texts.language_button, options,
        byAnswer: Object.fromEntries(options.map(([id]) => [id, CHANGED_TARGET])), fallback: texts.fallback,
      }),
    },
  };
}

// Reached by a tapped row or by typing a language name: says so in the new language and returns to the menu.
export function buildLanguageChangedFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.LANGUAGE_CHANGED, label: 'Idioma escolhido', startNodeId: 'changed',
    nodes: { changed: messageNode({ id: 'changed', text: texts.language_changed, next: MENU_ENTRY }) },
  };
}
