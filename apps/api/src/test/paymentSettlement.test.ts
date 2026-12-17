// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { PaymentSettlementService } from '@/modules/payments/paymentSettlement.service';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { ReservationDatesUnavailableError } from '@/shared/errors/AppError';

const RESERVATION_ID = 'reservation-1';
const chargeOf = (purpose: string) => ({ id: `charge-${purpose}`, reference: `reservation:${RESERVATION_ID}`, tenantKey: 'tenant-1', purpose, status: 'approved' });

type Setup = {
  readonly before?: Partial<ReservationRow>;
  readonly changed?: boolean;
  readonly datesTaken?: boolean;
  readonly approvedCount?: number;
};

function serviceWith(setup: Setup): { readonly service: PaymentSettlementService; readonly approved: string[]; readonly reversed: string[] } {
  const approved: string[] = [];
  const reversed: string[] = [];
  const row = { id: RESERVATION_ID, tenantId: 'tenant-1', code: 'RES-NFS01', status: 'awaiting_payment', ...setup.before } as ReservationRow;
  const service = new PaymentSettlementService({
    scheduler: {} as never,
    reservationsService: {
      setStatusBySystem: async () => {
        if (setup.datesTaken) throw new ReservationDatesUnavailableError();
        return { changed: setup.changed ?? true, before: row };
      },
      publish: () => undefined, findRow: async () => row,
    } as never,
    notifyStaff: (async () => undefined) as never,
    recordReversal: (async () => undefined) as never,
    notifyGuestOfRefund: async () => undefined,
    scheduleBalance: async () => undefined,
    countApprovedStayCharges: async () => setup.approvedCount ?? 1,
    onApproved: async (charge) => { approved.push(charge.id); },
    onReversed: async (charge) => { reversed.push(charge.id); },
  });
  return { service, approved, reversed };
}

describe('the NFS-e is requested only for money that really paid the stay', () => {
  test('a payment that confirms the stay asks for the note', async () => {
    const { service, approved } = serviceWith({});
    await service.settleApproved({ charge: chargeOf('full'), eventId: 'event-1' } as never);
    expect(approved).toEqual(['charge-full']);
  });

  test('a repeated notice of a stay already confirmed by this charge asks again (idempotent downstream)', async () => {
    const { service, approved } = serviceWith({ changed: false, before: { status: 'confirmed' } });
    await service.settleApproved({ charge: chargeOf('deposit'), eventId: 'event-1' } as never);
    expect(approved).toEqual(['charge-deposit']);
  });

  test('the balance asks for the note', async () => {
    const { service, approved } = serviceWith({ before: { status: 'confirmed' } });
    await service.settleApproved({ charge: chargeOf('balance'), eventId: 'event-1' } as never);
    expect(approved).toEqual(['charge-balance']);
  });

  test('dates taken (the money is to be refunded) never asks for a note', async () => {
    const { service, approved } = serviceWith({ datesTaken: true, before: { status: 'expired' } });
    await service.settleApproved({ charge: chargeOf('full'), eventId: 'event-1' } as never);
    expect(approved).toEqual([]);
  });

  test('a payment that cleared on a closed reservation never asks for a note', async () => {
    const { service, approved } = serviceWith({ changed: false, before: { status: 'cancelled' } });
    await service.settleApproved({ charge: chargeOf('full'), eventId: 'event-1' } as never);
    expect(approved).toEqual([]);
  });

  test('the second payment of the same stay (paid twice) never asks for a note', async () => {
    const { service, approved } = serviceWith({ changed: false, before: { status: 'confirmed' }, approvedCount: 2 });
    await service.settleApproved({ charge: chargeOf('full'), eventId: 'event-1' } as never);
    expect(approved).toEqual([]);
  });

  test('the security deposit never asks for a note', async () => {
    const { service, approved } = serviceWith({ before: { status: 'confirmed' } });
    await service.settleApproved({ charge: chargeOf('security_deposit'), eventId: 'event-1' } as never);
    expect(approved).toEqual([]);
  });

  test('a refund or chargeback of a stay charge is passed on (the invoice side warns the team)', async () => {
    const { service, reversed } = serviceWith({ before: { status: 'confirmed' } });
    await service.noticeRefunded({ charge: { ...chargeOf('full'), status: 'refunded' }, eventId: 'event-2', previousStatus: 'approved' } as never);
    expect(reversed).toEqual(['charge-full']);
  });
});
