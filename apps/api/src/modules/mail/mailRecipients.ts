// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RecipientResolverPort } from '@adatechnology/notification-contracts';
import { leads as couponLeads } from '@adatechnology/coupon-module';
import { templates } from '@adatechnology/notification-module';
import { accountChallenges, users } from '@adatechnology/user-module/schema';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, guestAccountChallenges, guestAccounts, reservations } from '@/infra/database/schema';

import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

import { MAIL_CHANNEL, MAIL_LOCALE } from './mail.constant';
import { toMailLocale } from './mailText';

// The guest's language, as long as the company still has e-mail models in it (turned off or never created = Portuguese, which always exists).
async function usableLocale(params: { readonly database: Database; readonly companyId: string; readonly stored: string | null }): Promise<SiteLocale> {
  const locale = toMailLocale(params.stored);
  if (locale === DEFAULT_SITE_LOCALE) return locale;
  const [found] = await params.database.select({ id: templates.id }).from(templates)
    .where(and(eq(templates.companyId, params.companyId), eq(templates.channel, MAIL_CHANNEL), eq(templates.locale, locale), eq(templates.active, true))).limit(1);
  return found ? locale : DEFAULT_SITE_LOCALE;
}

// The module only knows an opaque user id: a reservation, an advance order, a guest account, a coupon lead or a staff member of this company.
export function createMailRecipientResolver(database: Database): RecipientResolverPort {
  return {
    resolve: async ({ userId, companyId }) => {
      const [reservation] = await database.select({ email: reservations.guestEmail, name: reservations.guestName, locale: reservations.locale }).from(reservations)
        .where(and(eq(reservations.id, userId), eq(reservations.tenantId, companyId)));
      if (reservation) return reservation.email ? { email: reservation.email, displayName: reservation.name, locale: await usableLocale({ database, companyId, stored: reservation.locale }) } : {};
      const [order] = await database.select({ email: advanceOrders.guestEmail, name: advanceOrders.customerName, locale: advanceOrders.locale }).from(advanceOrders)
        .where(and(eq(advanceOrders.id, userId), eq(advanceOrders.tenantId, companyId)));
      if (order) return order.email ? { email: order.email, displayName: order.name, locale: await usableLocale({ database, companyId, stored: order.locale }) } : {};
      const [guest] = await database.select({ email: guestAccounts.email, name: guestAccounts.name, locale: guestAccounts.locale }).from(guestAccounts)
        .where(and(eq(guestAccounts.id, userId), eq(guestAccounts.tenantId, companyId)));
      if (guest) return guest.email ? { email: guest.email, displayName: guest.name, locale: await usableLocale({ database, companyId, stored: guest.locale }) } : {};
      // A challenge row points at the address it is about (the NEW e-mail to confirm, the OLD one to warn), not at the account's current one.
      const [challenge] = await database.select({ email: guestAccountChallenges.target, name: guestAccounts.name, locale: guestAccounts.locale }).from(guestAccountChallenges)
        .innerJoin(guestAccounts, eq(guestAccounts.id, guestAccountChallenges.guestId))
        .where(and(eq(guestAccountChallenges.id, userId), eq(guestAccountChallenges.tenantId, companyId)));
      if (challenge) return { email: challenge.email, displayName: challenge.name, locale: await usableLocale({ database, companyId, stored: challenge.locale }) };
      const [lead] = await database.select({ email: couponLeads.email, name: couponLeads.name }).from(couponLeads)
        .where(and(eq(couponLeads.id, userId), eq(couponLeads.companyId, companyId)));
      if (lead?.email) return { email: lead.email, displayName: lead.name ?? lead.email, locale: MAIL_LOCALE };
      // Same idea for the team: the challenge row of the staff module points at the address it is about.
      const [staffChallenge] = await database.select({ email: accountChallenges.target, name: users.name }).from(accountChallenges)
        .innerJoin(users, eq(users.id, accountChallenges.userId))
        .where(and(eq(accountChallenges.id, userId), eq(users.companyId, companyId)));
      if (staffChallenge) return { email: staffChallenge.email, displayName: staffChallenge.name, locale: MAIL_LOCALE };
      const [staff] = await database.select({ email: users.email, name: users.name }).from(users)
        .where(and(eq(users.id, userId), eq(users.companyId, companyId)));
      return staff ? { email: staff.email, displayName: staff.name, locale: MAIL_LOCALE } : {};
    },
  };
}
