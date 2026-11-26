// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageCategory } from '@/modules/catalog/packages.service';

import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, NAV_OPTION, NODE } from './botFlows.constant';
import { actionNode, checkNode, choiceNode, dynamicChoiceNode, handoffNode, messageNode, setContextNode, type BotFlowGraph, type BotTexts } from './flowNodes';
import { emptyChoiceNode, flowTarget } from './frontDeskFlows';

const PACKAGE_ACTIONS_TEXT = 'Gostou? Posso anotar um pedido de reserva para você 😊';
const RESTAURANT_ACTIONS_TEXT = 'Quer garantir seu prato? Faça um pedido antecipado e a cozinha prepara tudo para você 😋';

export function buildPackagesFlow(params: { readonly texts: BotTexts; readonly category: PackageCategory }): BotFlowGraph {
  const { texts, category } = params;
  const isLodging = category === 'lodging';
  const provider = isLodging ? CHOICE_PROVIDER.LODGING_PACKAGES : CHOICE_PROVIDER.EVENT_PACKAGES;
  return {
    key: isLodging ? FLOW_KEY.LODGING : FLOW_KEY.EVENTS,
    label: isLodging ? 'Pacotes de hospedagem' : 'Pacotes de eventos',
    startNodeId: 'check',
    nodes: {
      check: actionNode({ id: 'check', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider }, next: 'has_options' }),
      has_options: checkNode({ id: 'has_options', whenPassed: 'pick', whenFailed: 'empty' }),
      pick: dynamicChoiceNode({
        id: 'pick', provider, contextKey: CONTEXT_KEY.PACKAGE_ID, question: isLodging ? texts.lodging_intro : texts.event_intro,
        listButtonLabel: 'Ver pacotes', fallback: texts.fallback, next: 'describe',
      }),
      describe: actionNode({ id: 'describe', kind: FLOW_ACTION.DESCRIBE_PACKAGE, params: { category, whenMissing: 'pick' }, next: 'details' }),
      details: messageNode({ id: 'details', text: `{{${CONTEXT_KEY.PACKAGE_DETAILS}}}`, next: isLodging ? 'catalog_link' : 'actions' }),
      ...(isLodging ? { catalog_link: messageNode({ id: 'catalog_link', text: texts.catalog_link, next: 'actions' }) } : {}),
      actions: choiceNode({
        id: 'actions', question: PACKAGE_ACTIONS_TEXT, options: [['reserve', '📝 Quero reservar'], ['others', '📦 Outros pacotes'], NAV_OPTION.HUMAN],
        byAnswer: { reserve: 'reserve', others: 'pick', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      reserve: setContextNode({ id: 'reserve', values: { [CONTEXT_KEY.RESERVATION_PRESET]: true }, next: flowTarget(FLOW_KEY.RESERVATION) }),
      empty: emptyChoiceNode({ texts, question: texts.packages_empty }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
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
      catalog_link: messageNode({ id: 'catalog_link', text: texts.catalog_link, next: 'actions' }),
      actions: choiceNode({
        id: 'actions', question: RESTAURANT_ACTIONS_TEXT,
        options: [['order', '🍽️ Fazer pedido'], ['categories', '📋 Outras categorias'], NAV_OPTION.HUMAN],
        byAnswer: { order: flowTarget(FLOW_KEY.ORDER), categories: 'categories', human: NODE.HANDOFF }, fallback: texts.fallback,
      }),
      empty: emptyChoiceNode({ texts, question: texts.restaurant_empty }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
