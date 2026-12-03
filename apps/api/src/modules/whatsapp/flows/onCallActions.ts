// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, lte, gte, sql } from 'drizzle-orm';

import { reservations } from '@/infra/database/schema';
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { isOpenAt } from '@/modules/tenants/shared/businessSchedule';
import { canonicalPhoneSql, reservationPhoneOf } from '@/shared/text/formatters';
import { readLocalClock } from '@/shared/time/dates';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';

const BRAZIL_COUNTRY_CODE = '55';
const DEFAULT_LABEL: Readonly<Record<string, string>> = { 'pt-BR': 'o plantão', en: 'the on-call contact', es: 'el contacto de guardia', 'zh-CN': '值班联系人' };

// The code of the lodging reservation the number holds right now (live, today between arrival and departure), or undefined.
async function findInHouseReservationCode(params: { readonly services: Pick<BotFlowServices, 'database'>; readonly tenantId: string; readonly phone: string; readonly today: string }): Promise<string | undefined> {
  const [row] = await params.services.database.select({ code: reservations.code }).from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), eq(reservations.requestType, 'reservation'), eq(reservations.kind, 'lodging'), inArray(reservations.status, [...LIVE_RESERVATION_STATUSES]),
    sql`${canonicalPhoneSql(reservations.guestPhone)} = ${reservationPhoneOf(params.phone)}`,
    lte(reservations.checkIn, params.today), gte(sql`COALESCE(${reservations.checkOut}, ${reservations.checkIn})`, params.today),
  )).limit(1);
  return row?.code;
}

// A hosted guest who asks for a person while the team is off gets the on-call contact (a WhatsApp button) and the team an urgent alert;
// anyone else, or a company without the contact, goes straight to the handoff ("the team answers at the next opening").
export function createOnCallActions(services: BotFlowServices): FlowActions {
  return {
    [FLOW_ACTION.CHECK_ON_CALL]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const skipped = { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const contact = await services.onCall.findActive(tenantId);
      if (!contact) return skipped;
      const tenant = await services.tenantsService.findById(tenantId);
      const now = services.now();
      if (isOpenAt({ entries: tenant.businessHours, exceptions: tenant.businessExceptions, timezone: tenant.timezone, now })) return skipped;
      const code = await findInHouseReservationCode({ services, tenantId, phone: session.whatsappNumber, today: readLocalClock({ now, timezone: tenant.timezone }).date });
      if (!code) return skipped;
      await services.alertOnCall({ tenantId, reservationCode: code, today: readLocalClock({ now, timezone: tenant.timezone }).date });
      const label = contact.label !== '' ? contact.label : DEFAULT_LABEL[currentBotLocale()] ?? DEFAULT_LABEL['pt-BR'] ?? '';
      const text = await services.botTexts.renderBotText({ tenantId, key: 'on_call_contact', variables: { onCallLabel: label } });
      void context;
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: true, [CONTEXT_KEY.ON_CALL_URL]: `https://wa.me/${BRAZIL_COUNTRY_CODE}${contact.phone}`, [botTextVariable('on_call_contact')]: text } };
    },
  };
}
