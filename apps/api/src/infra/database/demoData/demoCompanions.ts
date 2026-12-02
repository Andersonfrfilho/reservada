// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanionInput } from '@/modules/reservations/reservationCompanion.types';
import type { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';

import { DEMO_FIRST_NAMES, DEMO_SURNAME, LOCAL_IP } from './demoData.constant';

const DIETARY_NOTES = ['', '', 'Sem lactose', '', 'Vegetariana', '', 'Sem glúten'] as const;
const COMPANION_NOTES = ['', 'Dorme no mesmo quarto', '', '', 'Usa cadeira de rodas', ''] as const;

function buildCompanions(params: { readonly adults: number; readonly children: number; readonly seed: number; readonly skipLast: boolean }): CompanionInput[] {
  const person = (seed: number) => `${DEMO_FIRST_NAMES[(seed * 3 + 7) % DEMO_FIRST_NAMES.length] ?? 'Pessoa'} ${DEMO_SURNAME}`;
  const adults = Array.from({ length: params.adults - 1 }, (_unused, slot): CompanionInput => ({
    slot, name: person(params.seed + slot), ageGroup: 'adult', childAge: null, gender: null, birthDate: slot === 0 && params.seed % 4 === 0 ? '1985-03-14' : null, dietaryNotes: DIETARY_NOTES[(params.seed + slot) % DIETARY_NOTES.length] ?? '', notes: COMPANION_NOTES[(params.seed + slot) % COMPANION_NOTES.length] ?? '',
  }));
  const children = Array.from({ length: params.children }, (_unused, slot): CompanionInput => ({
    slot, name: person(params.seed + 10 + slot), ageGroup: 'child', childAge: null, gender: null, birthDate: null, dietaryNotes: DIETARY_NOTES[(params.seed + slot) % DIETARY_NOTES.length] ?? '', notes: '',
  }));
  const all = [...adults, ...children];
  return params.skipLast ? all.slice(0, -1) : all;
}

// Every other booking with room for it lists its companions (all but the booker), so the panel shows both the full and the empty case.
export async function seedDemoCompanions(params: { readonly service: ReservationCompanionsService; readonly tenantId: string; readonly staffId: string; readonly views: readonly ReservationView[] }): Promise<void> {
  for (const [index, view] of params.views.entries()) {
    if (index % 2 === 1 || view.guests < 2) continue;
    await params.service.replaceForStaff({
      tenantId: params.tenantId, reservationId: view.id, actorId: params.staffId, ip: LOCAL_IP,
      companions: buildCompanions({ adults: view.adults, children: view.children, seed: index, skipLast: index % 4 === 2 }),
    });
  }
}
