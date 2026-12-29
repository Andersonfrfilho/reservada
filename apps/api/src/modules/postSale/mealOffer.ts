// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, ne } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, type reservations } from '@/infra/database/schema';
import type { MenuItemView, MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { listTablePeriods } from '@/modules/reservations/tableBookingHours';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { availableItems } from '@/modules/whatsapp/flows/flowContext';
import { parseSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { addDaysToIso, minutesFromTime, parseClockTime, readLocalClock } from '@/shared/time/dates';

type Meal = 'breakfast' | 'lunch' | 'dinner';
type Stay = typeof reservations.$inferSelect;
type MealSlot = { readonly meal: Meal; readonly date: string; readonly time: string; readonly dishes: readonly MenuItemView[] };

const MEALS = {
  'pt-BR': { breakfast: 'Café da manhã', lunch: 'Almoço', dinner: 'Jantar', order: 'Veja o cardápio e encomende' },
  en: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', order: 'Browse the menu and order' },
  es: { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', order: 'Consulta el menú y haz tu pedido' },
  'zh-CN': { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', order: '查看菜单并预订' },
} satisfies Record<SiteLocale, Record<Meal | 'order', string>>;

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function mealOf(label: string): Meal | undefined {
  const text = normalize(label);
  if (/\b(cafe da manha|breakfast|desayuno)\b/.test(text)) return 'breakfast';
  if (/\b(almoco|lunch|almuerzo)\b/.test(text)) return 'lunch';
  if (/\b(jantar|janta|dinner|cena)\b/.test(text)) return 'dinner';
  return undefined;
}

function matchesMeal(item: MenuItemView, meal: Meal): boolean {
  const category = normalize(item.category);
  const named = mealOf(category);
  if (named) return named === meal;
  if (meal === 'breakfast') return /\b(cafes?|lanches|padaria)\b/.test(category);
  return /\b(pratos?|refeicoes|principais|massas|grelhados)\b/.test(category);
}

export function selectMealSlot(params: {
  readonly tenant: Tenant; readonly checkIn: string; readonly checkOut: string | null; readonly arrival: string; readonly departure?: string | undefined;
  readonly included: string; readonly items: readonly MenuItemView[]; readonly now: Date;
}): MealSlot | undefined {
  const { tenant, checkIn, checkOut, arrival, departure, included, items, now } = params;
  const clock = readLocalClock({ now, timezone: tenant.timezone });
  const tomorrow = addDaysToIso({ isoDate: checkIn, days: 1 });
  const packageMeals = normalize(included);
  const breakfastIncluded = /cafe da manha/.test(packageMeals)
    || /\b(inclus[oa]s?|incluid[oa]s?)\b/.test(normalize(tenant.siteSettings.stay?.breakfast ?? ''));
  for (const date of [checkIn, tomorrow]) {
    if (date < clock.date || date > (checkOut ?? checkIn)) continue;
    if (date === checkOut && !departure) continue;
    const periods = listTablePeriods({ date, businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, tableSlots: tenant.siteSettings.tableBooking?.slots }) ?? [];
    const slots = periods.flatMap((period) => {
      const meal = mealOf(period.label);
      return meal ? period.times.map((time) => ({ meal, time })) : [];
    }).sort((a, b) => a.time.localeCompare(b.time));
    for (const { meal, time } of slots) {
      if (date === checkIn && time < arrival) continue;
      if (date === checkOut && departure && time >= departure) continue;
      if (date === clock.date && minutesFromTime(time) <= clock.minutesOfDay) continue;
      if ((meal === 'breakfast' && breakfastIncluded)
        || (meal === 'lunch' && /\balmoco\b/.test(packageMeals)) || (meal === 'dinner' && /\bjantar\b/.test(packageMeals))) continue;
      const dishes = availableItems({ items, date, time }).filter((item) => item.isAvailable && item.priceCents > 0 && !item.isSoldWithDish
        && item.minimumAge === null && (!item.serveFrom || time >= item.serveFrom) && (!item.serveUntil || time <= item.serveUntil)
        && matchesMeal(item, meal)).slice(0, 2);
      if (dishes.length) return { meal, date, time, dishes };
    }
  }
  return undefined;
}

export function createPostSaleMealOffer(dependencies: {
  readonly database: Database; readonly packages: Pick<PackagesService, 'list'>; readonly menu: Pick<MenuItemsService, 'list'>;
  readonly siteUrl: (path: string) => string;
}): (stay: Stay, tenant: Tenant, now: Date) => Promise<string | undefined> {
  return async (stay, tenant, now) => {
    if (stay.kind !== 'lodging' || !stay.guestAccountId || !stay.offersConsentAt) return undefined;
    if (!tenant.siteSettings.tableBooking?.slots?.length) return undefined;
    const [existing] = await dependencies.database.select({ id: advanceOrders.id }).from(advanceOrders)
      .where(and(eq(advanceOrders.tenantId, stay.tenantId), eq(advanceOrders.reservationId, stay.id), ne(advanceOrders.status, 'cancelled'))).limit(1);
    if (existing) return undefined;
    const offer = stay.packageId
      ? (await dependencies.packages.list({ tenantId: stay.tenantId, category: 'lodging' })).find((item) => item.id === stay.packageId)
      : undefined;
    const arrival = parseClockTime(stay.reservedTime ?? '') ?? offer?.details.booking?.checkInTime ?? parseClockTime(tenant.siteSettings.stay?.checkIn ?? '');
    if (!arrival) return undefined;
    const departure = offer?.details.booking?.checkOutTime ?? parseClockTime(tenant.siteSettings.stay?.checkOut ?? '');
    const items = await dependencies.menu.list({ tenantId: stay.tenantId, onlyAvailable: true });
    const slot = selectMealSlot({ tenant, checkIn: stay.checkIn, checkOut: stay.checkOut, arrival, departure, included: offer?.includes ?? '', items, now });
    if (!slot) return undefined;

    const locale = parseSiteLocale(stay.locale) ?? 'pt-BR';
    const words = MEALS[locale];
    const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(`${slot.date}T12:00:00Z`));
    const price = new Intl.NumberFormat(locale, { currency: 'BRL', style: 'currency' });
    const query = new URLSearchParams({ reserva: stay.code, pedidoData: slot.date, pedidoHora: slot.time });
    const dishes = slot.dishes.map((dish) => `• ${dish.name} — ${price.format(dish.priceCents / 100)}`).join('\n');
    return `*${words[slot.meal]} · ${date} · ${slot.time}*\n${dishes}\n${words.order} · ${dependencies.siteUrl(`/conta?${query}`)}`;
  };
}
