// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorIdentity, CommunityAuthorPort, CommunityEligibility } from '@adatechnology/content-contracts';
import { and, desc, eq, isNotNull, lt } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, reservations, tenants } from '@/infra/database/schema';
import { parseCookies } from '@/infra/http/cookies';
import { GUEST_SESSION_COOKIE, type GuestsService } from '@/modules/guests/guests.service';
import { readLocalClock } from '@/shared/time/dates';

const ELIGIBLE_STATUS = 'confirmed';
const REFERENCE_MONTH_LENGTH = 7;

export function toDefaultDisplayName(fullName: string): string {
  const [firstName = '', ...otherNames] = fullName.trim().split(/\s+/);
  const lastName = otherNames.at(-1);
  return lastName ? `${firstName} ${lastName.charAt(0).toUpperCase()}.` : firstName;
}

// The session is the guest-area cookie; eligibility is a confirmed stay already over in the company time zone.
export class GuestCommunityAuthor implements CommunityAuthorPort {
  constructor(
    private readonly database: Database,
    private readonly guestsService: Pick<GuestsService, 'authenticate'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async resolveAuthor(params: { readonly headers: Readonly<Record<string, string>> }): Promise<CommunityAuthorIdentity | undefined> {
    const cookies = parseCookies(params.headers['cookie'] ?? null);
    const principal = await this.guestsService.authenticate(cookies[GUEST_SESSION_COOKIE]);
    if (!principal) return undefined;
    const [account] = await this.database.select({ name: guestAccounts.name }).from(guestAccounts)
      .where(and(eq(guestAccounts.id, principal.guestId), eq(guestAccounts.tenantId, principal.tenantId)));
    if (!account) return undefined;
    return { companyId: principal.tenantId, accountId: principal.guestId, defaultDisplayName: toDefaultDisplayName(account.name) };
  }

  async checkEligibility(params: { readonly companyId: string; readonly accountId: string }): Promise<CommunityEligibility> {
    const [tenant] = await this.database.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, params.companyId));
    if (!tenant) return { eligible: false };
    const today = readLocalClock({ now: this.now(), timezone: tenant.timezone }).date;
    const [stay] = await this.database.select({ checkIn: reservations.checkIn }).from(reservations)
      .where(and(
        eq(reservations.tenantId, params.companyId), eq(reservations.guestAccountId, params.accountId),
        eq(reservations.status, ELIGIBLE_STATUS), isNotNull(reservations.checkOut), lt(reservations.checkOut, today),
      ))
      .orderBy(desc(reservations.checkIn)).limit(1);
    if (!stay) return { eligible: false };
    return { eligible: true, referenceMonth: stay.checkIn.slice(0, REFERENCE_MONTH_LENGTH) };
  }
}
