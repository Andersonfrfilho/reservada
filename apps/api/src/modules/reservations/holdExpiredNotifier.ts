// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { enqueueHoldExpiredWhatsApp } from '@/modules/whatsapp/guestHoldExpiredWhatsApp';
import type { StaffOutboundQueue } from '@/modules/whatsapp/resilience/staffOutboundQueue';

import type { HoldExpiredNotifier } from './holdExpiry.service';

// The guest hears about it where they can be reached: the durable WhatsApp queue and the e-mail (when the booking has one). Both dedupe on the timer's nonce,
// so a retry or a second run queues nothing new; one channel failing does not keep the other from going out, and the timer retries only the failed one.
export function createHoldExpiredNotifier(params: { readonly mail: Pick<MailService, 'sendGuestReservationMail'>; readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'> }): HoldExpiredNotifier {
  return async ({ tenantId, reservationId, holdNonce }) => {
    const results = await Promise.allSettled([
      enqueueHoldExpiredWhatsApp({ outbound: params.outbound, tenantId, reservationId, holdNonce }),
      params.mail.sendGuestReservationMail({ tenantId, reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED, dedupeSuffix: holdNonce, buttons: 'rebook' }),
    ]);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failure) throw failure.reason;
  };
}
