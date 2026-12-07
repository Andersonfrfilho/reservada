// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { enqueueHoldExpiredWhatsApp } from '@/modules/whatsapp/guestHoldExpiredWhatsApp';
import type { StaffOutboundQueue } from '@/modules/whatsapp/resilience/staffOutboundQueue';

import { HOLD_STATUS } from './holdGuards';
import type { HoldExpiredNotifier } from './holdExpiry.service';

// The guest hears about it where they can be reached: the durable WhatsApp queue and the e-mail (when the booking has one). Both dedupe on the timer's nonce,
// so a retry or a second run queues nothing new; a channel that fails rejects (the mail variant that throws) so the timer retries, and the other channel still goes out first.
export function createHoldExpiredNotifier(params: { readonly mail: Pick<MailService, 'sendGuestReservationMailOrThrow'>; readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'> }): HoldExpiredNotifier {
  return async ({ tenantId, reservationId, holdNonce }) => {
    const results = await Promise.allSettled([
      enqueueHoldExpiredWhatsApp({ outbound: params.outbound, tenantId, reservationId, holdNonce }),
      params.mail.sendGuestReservationMailOrThrow({ tenantId, reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED, dedupeSuffix: holdNonce, buttons: 'rebook', onlyIfStatus: HOLD_STATUS.EXPIRED }),
    ]);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failure) throw failure.reason;
  };
}
