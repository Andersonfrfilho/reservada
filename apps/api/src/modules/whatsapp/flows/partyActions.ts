// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { countBabies, MAXIMUM_CHILD_AGE } from '@/shared/booking/party';
import { botRowLabel } from '@/modules/bot/shared/botLabels.constant';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedPhrase, describeBabies } from '@/shared/i18n/botWords';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, MAXIMUM_GUESTS, type PartyContext } from './botFlows.constant';
import { describeAges, parseChildAges, parseChildrenCount } from './childAges';
import { failedCheck, listRow, pageOf, passedCheck, readNumber, readText } from './flowContext';
import { maximumPeople } from './peopleActions';
import type { PeopleCategory } from './peopleNodes';

type FlowContext = Readonly<Record<string, unknown>>;

const SHORTCUT_COUNT = 6;
const NO_CHILDREN_ID = '0';

function keysOf(value: unknown): PartyContext {
  return value as PartyContext;
}

function categoryOf(value: unknown): PeopleCategory {
  return value === 'event' || value === 'order' || value === 'reservation' ? value : 'lodging';
}

// How many children still fit: the capacity of the package (or of the largest one) minus the adults already told.
async function maximumChildren(params: { readonly services: Pick<BotFlowServices, 'packagesService'>; readonly tenantId: string; readonly category: PeopleCategory; readonly keys: PartyContext; readonly context: FlowContext }): Promise<number> {
  const capacity = await maximumPeople({ services: params.services, tenantId: params.tenantId, category: params.category, context: params.context });
  return Math.max(0, Math.min(capacity, MAXIMUM_GUESTS) - (readNumber(params.context, params.keys.adults) ?? 1));
}

export function createPartyProviders(services: BotFlowServices): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.CHILDREN_COUNTS]: async ({ node, session, context, page, pageSize }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const maximum = await maximumChildren({ services, tenantId: session.companyId, category: categoryOf(node.actionParams?.['category']), keys, context });
      const counts = Array.from({ length: Math.min(SHORTCUT_COUNT, maximum) }, (_unused, index) => index + 1);
      const options = [
        listRow({ id: NO_CHILDREN_ID, title: botRowLabel('noChildren') }),
        ...counts.map((count) => listRow({ id: String(count), title: countedPhrase({ locale: currentBotLocale(), noun: 'child', count }) })),
      ];
      return pageOf({ options, page, pageSize });
    },
  };
}

export function createPartyActions(services: BotFlowServices): FlowActions {
  const { botTexts } = services;
  return {
    [FLOW_ACTION.RESOLVE_CHILDREN]: async ({ node, session, context }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const count = parseChildrenCount(String(context[keys.children] ?? ''));
      const maximum = await maximumChildren({ services, tenantId: session.companyId, category: categoryOf(node.actionParams?.['category']), keys, context });
      if (count !== undefined && count >= 0 && count <= maximum) return { context: passedCheck({ [keys.children]: count }) };
      const isOverCapacity = count !== undefined && count > maximum;
      const message = await botTexts.renderBotText({
        tenantId: session.companyId, key: isOverCapacity ? 'party_children_over_capacity' : 'invalid_number', variables: { capacity: String(maximum) },
      });
      return { context: { ...failedCheck(context), [keys.children]: null, [CONTEXT_KEY.PEOPLE_ERROR]: message } };
    },
    // Total = adults + children. Passes (nothing to ask) only without children.
    [FLOW_ACTION.SETTLE_PARTY]: async ({ node, context }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const adults = readNumber(context, keys.adults) ?? 1;
      const children = readNumber(context, keys.children) ?? 0;
      return { context: { [keys.total]: adults + children, [keys.ages]: [], [keys.months]: [], [keys.cribs]: 0, [keys.cribAnswer]: null, [keys.agesText]: null, [CONTEXT_KEY.CHECK_PASSED]: children === 0, [CONTEXT_KEY.INVALID_COUNT]: 0 } };
    },
    // Passes when some child is a baby (0-2): the crib question follows; the question text says "o bebê" or "os 2 bebês".
    [FLOW_ACTION.CHECK_BABIES]: async ({ node, session, context }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const babies = countBabies(partyOfContext({ context, keys }).childrenAges);
      if (babies === 0) return { context: failedCheck(context) };
      const babiesLabel = describeBabies({ locale: currentBotLocale(), count: babies });
      const question = await botTexts.renderBotText({ tenantId: session.companyId, key: 'party_ask_crib', variables: { babiesLabel } });
      return { context: passedCheck({ [CONTEXT_KEY.CRIB_QUESTION]: question }) };
    },
    // "Sim" = one crib per baby.
    [FLOW_ACTION.SET_CRIBS]: async ({ node, context }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const babies = countBabies(partyOfContext({ context, keys }).childrenAges);
      return { context: { [keys.cribs]: context[keys.cribAnswer] === 'yes' ? babies : 0 } };
    },
    [FLOW_ACTION.PARSE_CHILD_AGES]: async ({ node, session, context }) => {
      const keys = keysOf(node.actionParams?.['keys']);
      const expected = readNumber(context, keys.children) ?? 0;
      const parsed = parseChildAges({ text: readText(context, keys.agesText) ?? '', expected });
      if (parsed.isValid) {
        const message = await botTexts.renderBotText({ tenantId: session.companyId, key: 'party_ages_ack', variables: { agesLabel: describeAges(parsed.ages, parsed.months) } });
        return { context: passedCheck({ [keys.ages]: parsed.ages, [keys.months]: parsed.months, [keys.cribs]: 0, [keys.cribAnswer]: null, [CONTEXT_KEY.PARTY_ACK]: message }) };
      }
      const message = await botTexts.renderBotText({
        tenantId: session.companyId, key: parsed.reason === 'range' ? 'party_ages_range' : 'party_ages_count',
        variables: { childrenCount: String(expected), maximumAge: String(MAXIMUM_CHILD_AGE) },
      });
      return { context: { ...failedCheck(context), [keys.agesText]: null, [CONTEXT_KEY.PEOPLE_ERROR]: message } };
    },
  };
}

// What the party questions collected, ready for `reservationsService.create`; an older conversation (only the total) is all adults.
export function partyOfContext(params: { readonly context: FlowContext; readonly keys: PartyContext }): {
  readonly adults: number; readonly children: number; readonly childrenAges: number[]; readonly childrenMonths: (number | null)[]; readonly cribsNeeded: number;
} {
  const { context, keys } = params;
  const children = readNumber(context, keys.children) ?? 0;
  const ages = Array.isArray(context[keys.ages]) ? (context[keys.ages] as unknown[]).filter((age): age is number => typeof age === 'number') : [];
  const adults = readNumber(context, keys.adults) ?? Math.max((readNumber(context, keys.total) ?? 1) - children, 1);
  const months = Array.isArray(context[keys.months]) ? (context[keys.months] as unknown[]).map((value) => (typeof value === 'number' ? value : null)) : [];
  const childrenMonths = ages.map((_age, index) => months[index] ?? null);
  return { adults, children, childrenAges: ages, childrenMonths, cribsNeeded: readNumber(context, keys.cribs) ?? 0 };
}
