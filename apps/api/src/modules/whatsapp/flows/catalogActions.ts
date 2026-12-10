// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DynamicChoiceProvider } from '@adatechnology/meta-whatsapp-contracts';

import type { MenuItemView } from '@/modules/catalog/menuItems.service';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import type { StayCalendar } from '@/shared/booking/stayRules.types';
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { formatMoney } from '@/shared/text/formatters';
import { WEEKDAY_NAMES, formatIsoDateBr } from '@/shared/time/dates';
import { shiftIsoDate } from '@/shared/booking/packageBookingRules';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedPhrase } from '@/shared/i18n/botWords';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import { isLocationFaq } from './frontDeskFlows';
import { describeFromPrice, describeRuleLines, fitsRequest, isPackageFree, periodOf, stayPeriodOf } from './packageFit';
import { fillScheduleVariables } from './scheduleVariables';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { categoriesOf, listRow, pageOf, readNumber, readText } from './flowContext';

const CATEGORY_EMOJI: Readonly<Record<PackageCategory, string>> = { lodging: '🏡', event: '🎉' };
const ALL_WEEKDAYS = 7;
const TEXT_MESSAGE_LIMIT = 4000;
const SUGGESTION_SEARCH_DAYS = 90;

export function describePackagePrice(params: { readonly item: PackageView; readonly quoteOnlyText: string }): string {
  return describeFromPrice(params);
}

function describePackage(params: { readonly item: PackageView; readonly quoteOnlyText: string }): string {
  const { item } = params;
  const lines = [`*${item.name}*`, `💰 ${describePackagePrice(params)}`];
  if (item.capacity) lines.push(`👥 ${item.capacity}`);
  lines.push(...describeRuleLines({ item, category: item.category }));
  if (item.includes) lines.push('', item.includes);
  if (item.notes) lines.push('', `_${item.notes}_`);
  return lines.join('\n').slice(0, TEXT_MESSAGE_LIMIT);
}

function describeServedDays(item: MenuItemView): string {
  const parts: string[] = [];
  if (item.weekdays.length < ALL_WEEKDAYS) parts.push(item.weekdays.map((weekday) => WEEKDAY_NAMES[weekday]?.slice(0, 3)).join(', '));
  if (item.serveFrom && item.serveUntil) parts.push(`${item.serveFrom}–${item.serveUntil}`);
  return parts.join(' · ');
}

function describeDish(item: MenuItemView): string {
  const served = describeServedDays(item);
  const lines = [`• *${item.name}* — ${formatMoney(item.priceCents)}`];
  if (item.description) lines.push(`  _${item.description}_`);
  if (served) lines.push(`  🗓️ ${served}`);
  return lines.join('\n');
}

// Packages whose units are held on the asked days are not offered (dates unknown: all of them).
export async function filterAvailable(params: {
  readonly services: BotFlowServices; readonly tenantId: string; readonly items: readonly PackageView[]; readonly checkIn: string | undefined; readonly checkOut: string | undefined;
  readonly calendar: StayCalendar;
}): Promise<PackageView[]> {
  const { checkIn } = params;
  if (!checkIn) return [...params.items];
  const free = await Promise.all(params.items.map((item) => isPackageFree({ reservationsService: params.services.reservationsService, tenantId: params.tenantId, item, checkIn, checkOut: params.checkOut, calendar: params.calendar })));
  return params.items.filter((_item, index) => free[index]);
}

// Below the package's minimum (a whole-house package that takes a smaller party): "Acomoda de 6 a 12 pessoas; o valor é o do pacote."
async function describeSmallerParty(params: { readonly services: BotFlowServices; readonly tenantId: string; readonly item: PackageView; readonly guests: number | undefined }): Promise<string | undefined> {
  const { item, guests } = params;
  const minimum = item.details.booking.minGuests;
  const capacity = guestLimitOfPackage(item);
  if (guests === undefined || minimum === null || capacity === undefined || guests >= minimum) return undefined;
  return params.services.botTexts.renderBotText({ tenantId: params.tenantId, key: 'package_smaller_party_note', variables: { minimumGuests: String(minimum), capacity: String(capacity) } });
}

export function createCatalogProviders(services: BotFlowServices): ChoiceProviders {
  const { packagesService, menuItemsService, botSettings, botTexts } = services;
  const packagesProvider = (category: PackageCategory): DynamicChoiceProvider => async ({ session, context, page, pageSize }) => {
    const guests = readNumber(context, CONTEXT_KEY.GUESTS);
    const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
    const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
    const [items, quoteOnlyText, calendar] = await Promise.all([
      packagesService.list({ tenantId: session.companyId, onlyActive: true, category }),
      botTexts.renderBotText({ tenantId: session.companyId, key: 'package_quote_only' }),
      loadStayCalendar({ executor: services.database, tenantId: session.companyId }),
    ]);
    const fitting = await filterAvailable({ services, tenantId: session.companyId, items: items.filter((item) => fitsRequest({ item, guests, checkIn, checkOut, calendar })), checkIn, checkOut, calendar });
    const options = await Promise.all(fitting.map(async (item) => listRow({
      id: item.id, title: `${CATEGORY_EMOJI[category]} ${item.name}`,
      description: (await describeSmallerParty({ services, tenantId: session.companyId, item, guests })) ?? describePackagePrice({ item, quoteOnlyText }),
    })));
    return pageOf({ options, page, pageSize });
  };
  return {
    [CHOICE_PROVIDER.LODGING_PACKAGES]: packagesProvider('lodging'),
    [CHOICE_PROVIDER.EVENT_PACKAGES]: packagesProvider('event'),
    [CHOICE_PROVIDER.MENU_CATEGORIES]: async ({ session, page, pageSize }) => {
      const items = await menuItemsService.list({ tenantId: session.companyId, onlyAvailable: true });
      const options = categoriesOf(items).map((category) => {
        const count = items.filter((item) => item.category === category).length;
        return listRow({ id: category, title: `🍽️ ${category}`, description: countedPhrase({ locale: currentBotLocale(), noun: 'option', count }) });
      });
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.FAQ_QUESTIONS]: async ({ session, page, pageSize }) => {
      const faq = await botSettings.activeFaq({ tenantId: session.companyId });
      return pageOf({ options: faq.map((entry) => listRow({ id: entry.id, title: `💡 ${entry.question}` })), page, pageSize });
    },
  };
}

export function createCatalogActions(services: BotFlowServices): FlowActions {
  const { packagesService, menuItemsService, botSettings, botTexts } = services;
  return {
    [FLOW_ACTION.DESCRIBE_PACKAGE]: async ({ node, session, context }) => {
      const category = node.actionParams?.['category'] === 'event' ? 'event' : 'lodging';
      const [items, quoteOnlyText] = await Promise.all([
        packagesService.list({ tenantId: session.companyId, onlyActive: true, category }),
        botTexts.renderBotText({ tenantId: session.companyId, key: 'package_quote_only' }),
      ]);
      const item = items.find((candidate) => candidate.id === readText(context, CONTEXT_KEY.PACKAGE_ID));
      if (!item) return { next: String(node.actionParams?.['whenMissing'] ?? '') };
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const calendar = checkIn ? await loadStayCalendar({ executor: services.database, tenantId: session.companyId }) : undefined;
      // A fixed length (Friday → Sunday, or a season's Sunday end) moves the departure the guest typed to the package's own.
      const period = checkIn && calendar ? periodOf({ item, checkIn, checkOut: readText(context, CONTEXT_KEY.CHECK_OUT), calendar }) : undefined;
      return { context: {
        ...(period && item.category === 'lodging' ? { [CONTEXT_KEY.CHECK_OUT]: period.checkOut } : {}),
        [CONTEXT_KEY.PACKAGE_NAME]: item.name, [CONTEXT_KEY.RESERVATION_KIND]: item.category,
        [CONTEXT_KEY.PACKAGE_URL]: `${services.siteUrl}/detalhe?id=${encodeURIComponent(item.id)}`,
        [CONTEXT_KEY.PACKAGE_DETAILS]: [describePackage({ item, quoteOnlyText }), await describeSmallerParty({ services, tenantId: session.companyId, item, guests: readNumber(context, CONTEXT_KEY.GUESTS) })].filter(Boolean).join('\n\n'),
      } };
    },
    // No package takes the group: when the dates have a free package that is simply too small, say which one so the guest sees an alternative.
    [FLOW_ACTION.DESCRIBE_NO_FIT]: async ({ node, session, context }) => {
      const category = node.actionParams?.['category'] === 'event' ? 'event' : 'lodging';
      const guests = readNumber(context, CONTEXT_KEY.GUESTS);
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
      const [items, calendar] = await Promise.all([
        packagesService.list({ tenantId: session.companyId, onlyActive: true, category }),
        loadStayCalendar({ executor: services.database, tenantId: session.companyId }),
      ]);
      const free = await filterAvailable({ services, tenantId: session.companyId, items: items.filter((item) => fitsRequest({ item, guests: undefined, checkIn, checkOut, calendar })), checkIn, checkOut, calendar });
      const largest = free.map((item) => ({ item, capacity: guestLimitOfPackage(item) })).filter((entry): entry is { item: PackageView; capacity: number } => entry.capacity !== undefined)
        .sort((left, right) => right.capacity - left.capacity)[0];
      if (!largest || guests === undefined || guests <= largest.capacity) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const text = await botTexts.renderBotText({ tenantId: session.companyId, key: 'package_none_fit_alternative', variables: { packageName: largest.item.name, capacity: String(largest.capacity), guests: String(guests) } });
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: true, [botTextVariable('package_none_fit_alternative')]: text } };
    },
    // The dates break the stay rules (weekend only, closed days) for every package: say why and offer the next free arrival,
    // instead of blaming the group size.
    [FLOW_ACTION.DESCRIBE_NO_DATES]: async ({ node, session, context }) => {
      const category = node.actionParams?.['category'] === 'event' ? 'event' : 'lodging';
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
      const [items, calendar] = await Promise.all([
        packagesService.list({ tenantId: session.companyId, onlyActive: true, category }),
        loadStayCalendar({ executor: services.database, tenantId: session.companyId }),
      ]);
      const notPassed = { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const first = items[0];
      if (!checkIn || !first || items.some((item) => fitsRequest({ item, guests: undefined, checkIn, checkOut, calendar }))) return notPassed;
      const reason = stayPeriodOf({ item: first, checkIn, checkOut, calendar }).violation ?? '';
      let suggestion = '';
      for (let day = 1; day <= SUGGESTION_SEARCH_DAYS && suggestion === ''; day += 1) {
        const candidate = shiftIsoDate(checkIn, day);
        // eslint-disable-next-line no-await-in-loop -- stops at the first free arrival
        const fitting = items.filter((item) => fitsRequest({ item, guests: undefined, checkIn: candidate, calendar }));
        // eslint-disable-next-line no-await-in-loop
        const free = await filterAvailable({ services, tenantId: session.companyId, items: fitting, checkIn: candidate, checkOut: undefined, calendar });
        const match = free[0];
        if (match) {
          const period = periodOf({ item: match, checkIn: candidate, checkOut: undefined, calendar });
          suggestion = period.checkOut ? `${formatIsoDateBr(period.checkIn)} → ${formatIsoDateBr(period.checkOut)}` : formatIsoDateBr(period.checkIn);
        }
      }
      const text = await botTexts.renderBotText({ tenantId: session.companyId, key: 'package_dates_unavailable', variables: { reason, suggestion: suggestion || '—' } });
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: true, [botTextVariable('package_dates_unavailable')]: text } };
    },
    [FLOW_ACTION.DESCRIBE_MENU_CATEGORY]: async ({ node, session, context }) => {
      const category = readText(context, CONTEXT_KEY.MENU_CATEGORY);
      const items = (await menuItemsService.list({ tenantId: session.companyId, onlyAvailable: true }))
        .filter((item) => item.category === category);
      if (items.length === 0) return { next: String(node.actionParams?.['whenMissing'] ?? '') };
      const text = [`*${category}* 🍽️`, ...items.map(describeDish)].join('\n\n');
      return { context: { [CONTEXT_KEY.MENU_CATEGORY_TEXT]: text.slice(0, TEXT_MESSAGE_LIMIT) } };
    },
    [FLOW_ACTION.LOAD_FAQ_ANSWER]: async ({ session, context }) => {
      const faq = await botSettings.activeFaq({ tenantId: session.companyId });
      const entry = faq.find((candidate) => candidate.id === readText(context, CONTEXT_KEY.FAQ_ID));
      return { context: {
        [CONTEXT_KEY.FAQ_ANSWER]: await fillScheduleVariables({ services, tenantId: session.companyId, text: entry?.answer ?? '' }),
        [CONTEXT_KEY.FAQ_IS_LOCATION]: entry ? isLocationFaq(entry) : false,
      } };
    },
  };
}
