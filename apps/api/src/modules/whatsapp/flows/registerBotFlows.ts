// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { createCatalogActions, createCatalogProviders } from './catalogActions';
import { createOrderActions, createOrderProviders } from './orderActions';
import { createReservationActions, createReservationProviders } from './reservationActions';

function createGenericActions(providers: ChoiceProviders): FlowActions {
  return {
    [FLOW_ACTION.SET_CONTEXT]: async ({ node }) => {
      const values = node.actionParams?.['values'];
      return { context: typeof values === 'object' && values !== null ? { ...(values as Record<string, unknown>) } : {} };
    },
    // Whether a choice provider has anything to offer, so the graph can say "nothing here" instead of an empty list.
    [FLOW_ACTION.CHECK_OPTIONS]: async ({ node, session, context }) => {
      const provider = providers[String(node.actionParams?.['provider'] ?? '')];
      if (!provider) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const firstPage = await provider({ node, session, context, page: 0, pageSize: 1 });
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: firstPage.options.length > 0 } };
    },
  };
}

// Every actionKind and choiceProvider the seeded graphs use is registered here.
export function registerBotFlows(params: { readonly module: MetaWhatsAppModule; readonly services: BotFlowServices }): void {
  const { services } = params;
  const flows = params.module.flows;
  if (!flows) return;
  const providers: ChoiceProviders = {
    ...createCatalogProviders(services),
    ...createOrderProviders(services),
    ...createReservationProviders(services),
  };
  const actions: FlowActions = {
    ...createGenericActions(providers),
    ...createCatalogActions(services),
    ...createOrderActions(services),
    ...createReservationActions(services),
  };
  for (const [key, provider] of Object.entries(providers)) flows.registerDynamicChoiceProvider(key, provider);
  for (const [kind, handler] of Object.entries(actions)) flows.registerFlowAction(kind, handler);
}
