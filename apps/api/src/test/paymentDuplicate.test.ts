// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { PaymentSettlementService } from '@/modules/payments/paymentSettlement.service';
import type { ReservationRow } from '@/modules/reservations/reservation.types';

const RESERVATION_ID = 'reservation-1';
const charge = { id: 'charge-2', reference: `reservation:${RESERVATION_ID}`, tenantKey: 'tenant-1', purpose: 'full', status: 'approved' };

function serviceWith(approvedCount: number): { readonly service: PaymentSettlementService; readonly notices: string[] } {
  const notices: string[] = [];
  const row = { id: RESERVATION_ID, tenantId: 'tenant-1', code: 'RES-DUP01', status: 'confirmed' } as ReservationRow;
  const service = new PaymentSettlementService({
    scheduler: {} as never,
    reservationsService: { setStatusBySystem: async () => ({ changed: false, before: row }), publish: () => undefined, findRow: async () => row } as never,
    notifyStaff: (async (notice: { title: string }) => { notices.push(notice.title); }) as never,
    recordReversal: (async () => undefined) as never,
    notifyGuestOfRefund: async () => undefined,
    scheduleBalance: async () => undefined,
    countApprovedStayCharges: async () => approvedCount,
  });
  return { service, notices };
}

describe('pagamento em duplicidade', () => {
  test('dois pagamentos aprovados do mesmo sinal avisam a equipe para estornar o a mais', async () => {
    const { service, notices } = serviceWith(2);
    await service.settleApproved({ charge, eventId: 'event-1' } as never);
    expect(notices.some((title) => title.includes('duplicidade'))).toBe(true);
  });
  test('um só pagamento aprovado não gera o aviso', async () => {
    const { service, notices } = serviceWith(1);
    await service.settleApproved({ charge, eventId: 'event-1' } as never);
    expect(notices.some((title) => title.includes('duplicidade'))).toBe(false);
  });
});
