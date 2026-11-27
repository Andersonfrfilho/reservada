// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanionInput } from '@/modules/reservations/reservationCompanion.types';
import type { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';

import { DEMO_FIRST_NAMES, DEMO_SURNAME, LOCAL_IP } from './demoData.constant';

const DIETARY_NOTES = ['', '', 'Sem lactose', '', 'Vegetariana', '', 'Sem glúten'] as const;
const COMPANION_NOTES = ['', 'Dorme no mesmo quarto', '', '', 'Usa cadeira de rodas', ''] as const;
const CHILD_AGES = [3, 7, 10, 5, 12] as const;

function buildCompanions(params: { readonly count: number; readonly seed: number }): CompanionInput[] {
  return Array.from({ length: params.count }, (_unused, position) => {
    const seed = params.seed + position;
    const isChild = seed % 3 === 1;
    return {
      name: `${DEMO_FIRST_NAMES[(seed * 3 + 7) % DEMO_FIRST_NAMES.length] ?? 'Pessoa'} ${DEMO_SURNAME}`,
      ageGroup: isChild ? 'child' : 'adult', childAge: isChild ? CHILD_AGES[seed % CHILD_AGES.length] ?? 6 : null,
      dietaryNotes: DIETARY_NOTES[seed % DIETARY_NOTES.length] ?? '', notes: COMPANION_NOTES[seed % COMPANION_NOTES.length] ?? '',
    };
  });
}

// Every other booking with room for it lists its companions (all but the booker), so the panel shows both the full and the empty case.
export async function seedDemoCompanions(params: { readonly service: ReservationCompanionsService; readonly tenantId: string; readonly staffId: string; readonly views: readonly ReservationView[] }): Promise<void> {
  for (const [index, view] of params.views.entries()) {
    if (index % 2 === 1 || view.guests < 2) continue;
    await params.service.replaceForStaff({
      tenantId: params.tenantId, reservationId: view.id, actorId: params.staffId, ip: LOCAL_IP,
      companions: buildCompanions({ count: view.guests - 1 - (index % 4 === 2 ? 1 : 0), seed: index }),
    });
  }
}
