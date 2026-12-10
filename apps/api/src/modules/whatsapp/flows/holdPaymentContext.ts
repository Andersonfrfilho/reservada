// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { reservations, securityDepositAcceptances } from '@/infra/database/schema';
import type { GuestPaymentView } from '@/modules/payments/reservationCharge.types';
import { formatMoney } from '@/shared/text/formatters';

import { CONTEXT_KEY } from './botFlows.constant';

// After a paid hold placed by the robot (T3.9): the charge the guest can pay right here (the Pix code, or the guest area where the card is paid in the page) and,
// for a stay inside the cancellation deadline, the security deposit whose term still waits. The guest just wrote, so this is inside the 24-hour window.
export async function holdPaymentContext(params: {
  readonly database: DatabaseExecutor; readonly tenantId: string; readonly reservationId: string; readonly payment: GuestPaymentView | undefined;
  // The guest area (or its claim link): a card charge is paid there, in Stripe's form, with Apple Pay and Google Pay.
  readonly cardPageUrl: string;
  // A charged hold that waits for payment by Pix or card: the guest area link is always offered, even when the charge came back in another shape,
  // so a confirmed reservation never ends without a way to pay.
  readonly awaitsPayment?: boolean;
}): Promise<Record<string, string | boolean>> {
  const open = params.payment?.charges.find((charge) => charge.status === 'pending');
  const pixCode = open?.pix?.copyPaste ?? '';
  const cardUrl = open?.kind === 'embedded' || (params.awaitsPayment === true && pixCode === '') ? params.cardPageUrl : '';
  const [row] = await params.database.select({ amountCents: reservations.securityDepositCents, acceptanceId: securityDepositAcceptances.id }).from(reservations)
    .leftJoin(securityDepositAcceptances, eq(securityDepositAcceptances.reservationId, reservations.id))
    .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
  const depositCents = row?.amountCents ?? 0;
  const isDepositWaiting = depositCents > 0 && !row?.acceptanceId;
  return {
    [CONTEXT_KEY.PAYMENT_PIX_CODE]: pixCode, [CONTEXT_KEY.HAS_PAYMENT_PIX]: pixCode !== '',
    [CONTEXT_KEY.PAYMENT_CARD_URL]: cardUrl, [CONTEXT_KEY.HAS_PAYMENT_CARD]: pixCode === '' && cardUrl !== '',
    [CONTEXT_KEY.HAS_PAYMENT_PENDING]: params.awaitsPayment === true,
    [CONTEXT_KEY.HAS_SECURITY_DEPOSIT]: isDepositWaiting,
    // The action renders the deposit text with this amount.
    securityDepositAmount: isDepositWaiting ? formatMoney(depositCents) : '',
  };
}
