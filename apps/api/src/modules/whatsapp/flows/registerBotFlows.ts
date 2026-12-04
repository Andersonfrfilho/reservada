// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { failedCheck, passedCheck, readText } from './flowContext';
import { createDateActions } from './dateActions';
import { createPendingCheckOutActions } from './pendingCheckOutActions';
import { createCatalogActions, createCatalogProviders } from './catalogActions';
import { createTableActions, createTableProviders } from './tableActions';
import { createLocationActions } from './locationActions';
import { createPartyActions, createPartyProviders } from './partyActions';
import { createPeopleActions, createPeopleProviders } from './peopleActions';
import { createOrderActions, createOrderProviders } from './orderActions';
import { createPackagePhotoAction } from './packagePhotoAction';
import { createWelcomeStickerAction } from './welcomeStickerAction';
import { createMyReservationActions, createMyReservationProviders } from './myReservationActions';
import { createMyRescheduleActions } from './myRescheduleActions';
import { createOnCallActions } from './onCallActions';
import { createContactPhoneActions } from './contactPhoneActions';
import { createEmailActions } from './emailActions';
import { createReservationActions, createReservationProviders } from './reservationActions';

function createGenericActions(providers: ChoiceProviders): FlowActions {
  return {
    [FLOW_ACTION.SET_CONTEXT]: async ({ node }) => {
      const values = node.actionParams?.['values'];
      return { context: typeof values === 'object' && values !== null ? { ...(values as Record<string, unknown>) } : {} };
    },
    // Free-text answers on choice nodes skip the runner's own length validation, so the graph checks them here.
    [FLOW_ACTION.CHECK_TEXT_LENGTH]: async ({ node, context }) => {
      const contextKey = String(node.actionParams?.['contextKey'] ?? '');
      const maximum = Number(node.actionParams?.['maximum']);
      const text = readText(context, contextKey);
      if (text === undefined || Array.from(text.trim()).length <= maximum) return { context: passedCheck() };
      return { context: { ...failedCheck(context), [contextKey]: null } };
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
    ...createPeopleProviders(services),
    ...createPartyProviders(services),
    ...createTableProviders(),
    ...createMyReservationProviders(services),
  };
  const actions: FlowActions = {
    ...createGenericActions(providers),
    [FLOW_ACTION.SEND_WELCOME_STICKER]: createWelcomeStickerAction({ module: params.module, welcomeSticker: services.welcomeSticker }),
    [FLOW_ACTION.SEND_PACKAGE_PHOTO]: createPackagePhotoAction({ module: params.module, database: services.database, mediaStore: services.mediaStore, packagesService: services.packagesService }),
    ...createCatalogActions(services),
    ...createDateActions(services),
    ...createPendingCheckOutActions(services),
    ...createOrderActions(services),
    ...createReservationActions(services),
    ...createEmailActions(services),
    ...createContactPhoneActions(services),
    ...createOnCallActions(services),
    ...createPeopleActions(services),
    ...createPartyActions(services),
    ...createLocationActions(services),
    ...createTableActions(services),
    ...createMyReservationActions(services),
    ...createMyRescheduleActions(services),
  };
  for (const [key, provider] of Object.entries(providers)) flows.registerDynamicChoiceProvider(key, provider);
  for (const [kind, handler] of Object.entries(actions)) flows.registerFlowAction(kind, handler);
}
