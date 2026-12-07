// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { PAYMENT_METHODS } from '@/shared/booking/paymentTerms';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { readLocalClock } from '@/shared/time/dates';

const TAG = 'Pagamentos';
const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const NOT_PAYABLE = 'Esta pré-reserva não pode mais ser paga por aqui: a data de entrada já chegou. Fale com a equipe.';
const bodySchema = z.object({ paymentMethod: z.enum(PAYMENT_METHODS).optional() });

export type GuestPayPendingDependencies = {
  readonly reservationsService: Pick<ReservationsService, 'listForGuest'>;
  readonly placeHold: Pick<PlaceHoldService, 'convertToHold'>;
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

// "Pagar" on a pre-reservation that is still a plain request (the team has not made it a hold yet): the guest asks for the payment and the same
// conversion the panel does runs now, on the reservation's own price, so the charge is created and the dates are held until the deadline.
// Only the guest's own reservation (404 like a code that does not exist) and only before the entry date.
export function buildGuestPayPendingRoutes(dependencies: GuestPayPendingDependencies): RouteDefinition[] {
  const { reservationsService, placeHold, tenantsService, activeGuestOf } = dependencies;
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/start', auth: ROUTE_AUTH.PUBLIC, tag: TAG, bodySchema,
      summary: 'Pagar uma pré-reserva ainda sem cobrança: vira reserva com prazo e gera o pagamento',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        limiter.consume(`${context.ip}:${principal.guestId}`);
        const rows = await reservationsService.listForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId });
        const row = rows.find((candidate) => candidate.code === (context.params['code'] ?? ''));
        if (!row) throw new NotFoundError('Reserva');
        const tenant = await tenantsService.findById(principal.tenantId);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (row.status === 'pending' && row.checkIn <= today) throw new ValidationError(NOT_PAYABLE);
        const view = await placeHold.convertToHold({
          tenantId: principal.tenantId, actorId: principal.guestId, actorKind: 'guest', ip: context.ip, reservationId: row.id, paymentMethod: context.body.paymentMethod,
        });
        return { data: { code: view.code, status: view.status } };
      },
    }),
  ];
}
