// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RecipientResolverPort } from '@adatechnology/notification-contracts';
import { leads as couponLeads } from '@adatechnology/coupon-module';
import { accountChallenges, users } from '@adatechnology/user-module/schema';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccountChallenges, guestAccounts, reservations } from '@/infra/database/schema';

import { MAIL_LOCALE } from './mail.constant';

// The module only knows an opaque user id: a reservation, a guest account, a coupon lead or a staff member of this company.
export function createMailRecipientResolver(database: Database): RecipientResolverPort {
  return {
    resolve: async ({ userId, companyId }) => {
      const [reservation] = await database.select({ email: reservations.guestEmail, name: reservations.guestName }).from(reservations)
        .where(and(eq(reservations.id, userId), eq(reservations.tenantId, companyId)));
      if (reservation) return reservation.email ? { email: reservation.email, displayName: reservation.name, locale: MAIL_LOCALE } : {};
      const [guest] = await database.select({ email: guestAccounts.email, name: guestAccounts.name }).from(guestAccounts)
        .where(and(eq(guestAccounts.id, userId), eq(guestAccounts.tenantId, companyId)));
      if (guest) return guest.email ? { email: guest.email, displayName: guest.name, locale: MAIL_LOCALE } : {};
      // A challenge row points at the address it is about (the NEW e-mail to confirm, the OLD one to warn), not at the account's current one.
      const [challenge] = await database.select({ email: guestAccountChallenges.target, name: guestAccounts.name }).from(guestAccountChallenges)
        .innerJoin(guestAccounts, eq(guestAccounts.id, guestAccountChallenges.guestId))
        .where(and(eq(guestAccountChallenges.id, userId), eq(guestAccountChallenges.tenantId, companyId)));
      if (challenge) return { email: challenge.email, displayName: challenge.name, locale: MAIL_LOCALE };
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
