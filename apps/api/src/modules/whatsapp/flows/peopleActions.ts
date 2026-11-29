// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import type { PackageCategory } from '@/modules/catalog/packages.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { MORE_THAN_PREFIX, RANGE_WORD, countedPhrase, countedWord } from '@/shared/i18n/botWords';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, MAXIMUM_GUESTS, PEOPLE_CHOICE } from './botFlows.constant';
import { failedCheck, listRow, pageOf, passedCheck, readText } from './flowContext';
import type { PeopleCategory } from './peopleNodes';


type FlowContext = Readonly<Record<string, unknown>>;

const UNKNOWN_PACKAGE_ID = 'none';
const MAXIMUM_ORDER_PEOPLE = 200;
const SHORTCUT_COUNT = 6;
const MORE_PATTERN = /mais de|acima de|more than|over|m[aá]s de|超过/;
const NUMBER_PATTERN = /^\D*(\d{1,3})\D*$/;

function isPackageKnown(context: FlowContext): boolean {
  const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
  return Boolean(packageId) && packageId !== UNKNOWN_PACKAGE_ID;
}

function categoryOf(value: unknown): PeopleCategory {
  return value === 'event' || value === 'order' || value === 'reservation' ? value : 'lodging';
}

function packageCategoryOf(params: { readonly category: PeopleCategory; readonly context: FlowContext }): PackageCategory {
  if (params.category === 'reservation') return params.context[CONTEXT_KEY.RESERVATION_KIND] === 'event' ? 'event' : 'lodging';
  return params.category === 'event' ? 'event' : 'lodging';
}

// How many people the list may offer: the chosen package's capacity, else the largest one among the active packages of the kind.
export async function maximumPeople(params: {
  readonly services: Pick<BotFlowServices, 'packagesService'>;
  readonly tenantId: string;
  readonly category: PeopleCategory;
  readonly context: FlowContext;
}): Promise<number> {
  if (params.category === 'order') return MAXIMUM_ORDER_PEOPLE;
  const { packagesService } = params.services;
  const packageId = readText(params.context, CONTEXT_KEY.PACKAGE_ID);
  if (packageId && packageId !== UNKNOWN_PACKAGE_ID) {
    try {
      const chosen = await packagesService.findById({ tenantId: params.tenantId, packageId });
      return guestLimitOfPackage(chosen) ?? MAXIMUM_GUESTS;
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }
  const items = await packagesService.list({ tenantId: params.tenantId, onlyActive: true, category: packageCategoryOf(params) });
  const limits = items.map((item) => guestLimitOfPackage(item));
  if (limits.length === 0 || limits.some((limit) => limit === undefined)) return MAXIMUM_GUESTS;
  return Math.max(...limits.map((limit) => limit ?? 0));
}

const PEOPLE_UNIT = { person: 'person', adult: 'adult' } as const;

function buildPeopleRows(params: { readonly maximum: number; readonly unit: keyof typeof PEOPLE_UNIT }): { id: string; title: string }[] {
  const { maximum } = params;
  const noun = PEOPLE_UNIT[params.unit];
  const locale = currentBotLocale();
  const plural = countedWord({ locale, noun, count: 2 });
  const rows = Array.from({ length: Math.min(SHORTCUT_COUNT, maximum) }, (_, index) => {
    const count = index + 1;
    return { id: String(count), title: countedPhrase({ locale, noun, count }) };
  });
  if (maximum > SHORTCUT_COUNT) rows.push({ id: PEOPLE_CHOICE.RANGE_ID, title: `${PEOPLE_CHOICE.RANGE_MINIMUM} ${RANGE_WORD[locale]} ${PEOPLE_CHOICE.RANGE_MAXIMUM} ${plural}` });
  if (maximum > PEOPLE_CHOICE.RANGE_MAXIMUM) rows.push({ id: PEOPLE_CHOICE.MORE_ID, title: `${MORE_THAN_PREFIX[locale]} ${PEOPLE_CHOICE.RANGE_MAXIMUM} ${plural}` });
  return rows;
}

export function createPeopleProviders(services: BotFlowServices): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.PEOPLE_COUNTS]: async ({ node, session, context, page, pageSize }) => {
      const category = categoryOf(node.actionParams?.['category']);
      const maximum = await maximumPeople({ services, tenantId: session.companyId, category, context });
      const unit = node.actionParams?.['unit'] === 'adult' ? 'adult' : 'person';
      return pageOf({ options: buildPeopleRows({ maximum, unit }).map(listRow), page, pageSize });
    },
  };
}

export function createPeopleActions(services: BotFlowServices): FlowActions {
  const { botTexts } = services;
  return {
    // The answer is a shortcut id, or whatever the customer typed: a number is taken as is when it fits.
    [FLOW_ACTION.RESOLVE_PEOPLE]: async ({ node, session, context }) => {
      const contextKey = String(node.actionParams?.['contextKey'] ?? CONTEXT_KEY.GUESTS);
      const category = categoryOf(node.actionParams?.['category']);
      const raw = String(context[contextKey] ?? '').trim().toLowerCase();
      if (raw === PEOPLE_CHOICE.RANGE_ID) return { context: { [contextKey]: null }, next: String(node.actionParams?.['rangeNode'] ?? '') };
      if (raw === PEOPLE_CHOICE.MORE_ID || MORE_PATTERN.test(raw)) return { context: { [contextKey]: null }, next: String(node.actionParams?.['moreNode'] ?? '') };
      const count = Number(NUMBER_PATTERN.exec(raw)?.[1]);
      const maximum = await maximumPeople({ services, tenantId: session.companyId, category, context });
      // Before a package is chosen, a larger group is fine here: the "no package holds that many" answer comes with the list.
      const limit = category === 'order' || isPackageKnown(context) ? maximum : MAXIMUM_GUESTS;
      if (Number.isInteger(count) && count >= 1 && count <= limit) return { context: passedCheck({ [contextKey]: count }) };
      const isOverCapacity = Number.isInteger(count) && count > maximum && maximum < MAXIMUM_GUESTS && isPackageKnown(context);
      const message = await botTexts.renderBotText({
        tenantId: session.companyId, key: isOverCapacity ? 'over_capacity' : 'invalid_number', variables: { capacity: String(maximum) },
      });
      return { context: { ...failedCheck(context), [contextKey]: null, [CONTEXT_KEY.PEOPLE_ERROR]: message } };
    },
  };
}
