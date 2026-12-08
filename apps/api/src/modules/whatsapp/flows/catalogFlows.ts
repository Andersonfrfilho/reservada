// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import type { PackageCategory } from '@/modules/catalog/packages.service';

import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, LINK_BUTTON, NAV_OPTION, NODE, PARTY_CONTEXT } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, ctaUrlNode, dateConfirmationNodes, dynamicChoiceNode, handoffNode, locationNodes, messageNode, pendingCheckOutNodes, questionNode, setContextNode, type BotFlowGraph, type BotTexts,
} from './flowNodes';
import { emptyChoiceNode, flowTarget } from './frontDeskFlows';
import { partyQuestionNodes } from './partyNodes';


export function buildPackagesFlow(params: { readonly texts: BotTexts; readonly category: PackageCategory }): BotFlowGraph {
  const { texts, category } = params;
  const isLodging = category === 'lodging';
  const provider = isLodging ? CHOICE_PROVIDER.LODGING_PACKAGES : CHOICE_PROVIDER.EVENT_PACKAGES;
  return {
    key: isLodging ? FLOW_KEY.LODGING : FLOW_KEY.EVENTS,
    label: isLodging ? 'Pacotes de hospedagem' : 'Pacotes de eventos',
    startNodeId: 'start',
    nodes: {
      start: actionNode({ id: 'start', kind: FLOW_ACTION.START_PACKAGE_SEARCH, params: { category }, next: 'check' }),
      check: actionNode({ id: 'check', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider }, next: 'has_options' }),
      // Lodging shows every package right away; the dates and people come after the guest picks one (the reservation flow asks them).
      has_options: checkNode({ id: 'has_options', whenPassed: isLodging ? 'pick' : 'intro', whenFailed: 'empty' }),
      intro: messageNode({ id: 'intro', text: texts.package_search_intro, next: isLodging ? 'checkin' : 'event_date' }),
      ...buildDateQuestions({ texts, isLodging }),
      ...partyQuestionNodes({ id: 'guests', texts, keys: PARTY_CONTEXT.RESERVATION, category, hasCribQuestion: true, next: 'check_fit' }),
      check_fit: actionNode({ id: 'check_fit', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider }, next: 'has_fit' }),
      has_fit: checkNode({ id: 'has_fit', whenPassed: 'pick', whenFailed: 'no_dates' }),
      // The dates, not the group, may be what no package takes (weekend-only rule): say so and offer the next free dates.
      no_dates: actionNode({ id: 'no_dates', kind: FLOW_ACTION.DESCRIBE_NO_DATES, params: { category }, next: 'has_no_dates' }),
      has_no_dates: checkNode({ id: 'has_no_dates', whenPassed: 'dates_choice', whenFailed: 'no_fit_alt' }),
      dates_choice: choiceNode({
        id: 'dates_choice', question: texts.package_dates_unavailable, options: [['dates', '📅 Outras datas'], NAV_OPTION.MENU],
        byAnswer: { dates: isLodging ? 'checkin' : 'event_date', menu: flowTarget(FLOW_KEY.MENU_ENTRY) }, fallback: texts.fallback,
      }),
      // A group bigger than the largest free package: name that package before offering the team.
      no_fit_alt: actionNode({ id: 'no_fit_alt', kind: FLOW_ACTION.DESCRIBE_NO_FIT, params: { category }, next: 'has_alt' }),
      has_alt: checkNode({ id: 'has_alt', whenPassed: 'alt_message', whenFailed: 'none_fit' }),
      alt_message: messageNode({ id: 'alt_message', text: texts.package_none_fit_alternative, next: 'none_fit' }),
      goodbye: messageNode({ id: 'goodbye', text: texts.goodbye }),
      pick: dynamicChoiceNode({
        id: 'pick', provider, contextKey: CONTEXT_KEY.PACKAGE_ID, question: isLodging ? texts.lodging_intro : texts.event_intro,
        listButtonLabel: 'Ver pacotes', fallback: texts.fallback, next: 'describe',
      }),
      describe: actionNode({ id: 'describe', kind: FLOW_ACTION.DESCRIBE_PACKAGE, params: { category, whenMissing: 'pick' }, next: 'photo' }),
      photo: actionNode({ id: 'photo', kind: FLOW_ACTION.SEND_PACKAGE_PHOTO, next: 'details' }),
      details: messageNode({ id: 'details', text: `{{${CONTEXT_KEY.PACKAGE_DETAILS}}}`, next: 'package_link' }),
      package_link: ctaUrlNode({
        id: 'package_link', body: texts.catalog_link, displayText: LINK_BUTTON.PACKAGE, url: `{{${CONTEXT_KEY.PACKAGE_URL}}}`, next: 'place',
      }),
      ...locationNodes({ id: 'place', next: 'actions' }),
      actions: choiceNode({
        // The team is offered later (at the end of the reservation), not as an early way out of choosing a lodging.
        id: 'actions', question: texts.package_actions, options: isLodging ? [['reserve', '📝 Quero reservar'], ['others', '📦 Outros pacotes']] : [['reserve', '📝 Quero reservar'], ['others', '📦 Outros pacotes'], NAV_OPTION.HUMAN],
        byAnswer: { reserve: 'reserve', others: 'pick', ...(isLodging ? {} : { human: NODE.HANDOFF }) }, fallback: texts.fallback,
      }),
      reserve: setContextNode({ id: 'reserve', values: { [CONTEXT_KEY.RESERVATION_PRESET]: true }, next: flowTarget(FLOW_KEY.RESERVATION) }),
      none_fit: emptyChoiceNode({ id: 'none_fit', texts, question: texts.package_none_fit, answersNo: 'goodbye' }),
      empty: emptyChoiceNode({ texts, question: texts.packages_empty }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}

// Dates come before the package list: lodging asks entry then exit, an event is a single day.
function buildDateQuestions(params: { readonly texts: BotTexts; readonly isLodging: boolean }): Record<string, FlowNodeData> {
  const { texts } = params;
  if (!params.isLodging) {
    return {
      event_date: questionNode({
        id: 'event_date', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_event_date,
        validation: { minDate: 'today' }, next: 'event_date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'event_date', role: 'event', contextKey: CONTEXT_KEY.CHECK_IN, next: 'guests' }),
    };
  }
  return {
    checkin: questionNode({
      id: 'checkin', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_checkin,
      validation: { minDate: 'today' }, next: 'checkin_confirm',
    }),
    ...dateConfirmationNodes({ id: 'checkin', role: 'checkIn', contextKey: CONTEXT_KEY.CHECK_IN, next: 'checkin_pending' }),
    ...pendingCheckOutNodes({ id: 'checkin', passedNext: 'checkout_confirm', failedNext: 'checkout' }),
    checkout: questionNode({
      id: 'checkout', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_OUT, question: texts.reservation_ask_checkout,
      validation: { minDate: 'today', afterContextKey: CONTEXT_KEY.CHECK_IN }, next: 'checkout_confirm',
    }),
    ...dateConfirmationNodes({ id: 'checkout', role: 'checkOut', contextKey: CONTEXT_KEY.CHECK_OUT, next: 'guests' }),
  };
}

export function buildRestaurantFlow(texts: BotTexts): BotFlowGraph {
  const provider = CHOICE_PROVIDER.MENU_CATEGORIES;
  return {
    key: FLOW_KEY.RESTAURANT, label: 'Cardápio', startNodeId: 'check',
    nodes: {
      check: actionNode({ id: 'check', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider }, next: 'has_options' }),
      has_options: checkNode({ id: 'has_options', whenPassed: 'categories', whenFailed: 'empty' }),
      categories: dynamicChoiceNode({
        id: 'categories', provider, contextKey: CONTEXT_KEY.MENU_CATEGORY, question: texts.restaurant_intro,
        listButtonLabel: 'Ver categorias', fallback: texts.fallback, next: 'describe',
      }),
      describe: actionNode({ id: 'describe', kind: FLOW_ACTION.DESCRIBE_MENU_CATEGORY, params: { whenMissing: 'categories' }, next: 'dishes' }),
      dishes: messageNode({ id: 'dishes', text: `{{${CONTEXT_KEY.MENU_CATEGORY_TEXT}}}`, next: 'catalog_link' }),
      catalog_link: ctaUrlNode({ id: 'catalog_link', body: texts.catalog_link, displayText: LINK_BUTTON.MENU, url: '{{catalogUrl}}', next: 'actions' }),
      actions: choiceNode({
        id: 'actions', question: texts.restaurant_actions,
        options: [['order', '🍽️ Fazer pedido'], ['categories', '📋 Outras categorias'], NAV_OPTION.HUMAN],
        byAnswer: { order: flowTarget(FLOW_KEY.ORDER), categories: 'categories', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      empty: emptyChoiceNode({ texts, question: texts.restaurant_empty }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
