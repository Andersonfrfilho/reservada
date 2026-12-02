// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Reservation } from '@/api/types';
import { describeCompanionsCount } from '@/lib/companions';
import { describePartyDraft, partyFromReservation } from '@/lib/party';
import { Icon } from '@/ui/Icon';
import { Tooltip } from '@/ui/Tooltip';

type GuestsCellProps = { row: Pick<Reservation, 'guests' | 'adults' | 'children' | 'childrenAges' | 'childrenMonths' | 'cribsNeeded' | 'hasSurprise' | 'addons' | 'companionsCount'>; suffix?: string };

// Total first, then who they are when there are children ("2 adultos · 1 criança (6 anos)"), then how many companions are already named.
export function GuestsCell({ row, suffix = '' }: GuestsCellProps): ReactNode {
  return (
    <>
      <strong>{row.guests}{suffix}</strong>
      {row.children > 0 ? <small className="guests-party">{describePartyDraft(partyFromReservation(row))}</small> : null}
      {row.cribsNeeded > 0 ? <Tooltip text={row.cribsNeeded === 1 ? 'Precisa de 1 berço' : `Precisa de ${row.cribsNeeded} berços`}><span className="companions-badge"><Icon name="baby" />Berço{row.cribsNeeded > 1 ? ` ×${row.cribsNeeded}` : ''}</span></Tooltip> : null}
      {row.hasSurprise ? <Tooltip text="O hóspede deixou uma ocasião especial ou algo que ama: abra a reserva"><span className="companions-badge"><Icon name="sparkles" />Surpresa</span></Tooltip> : null}
      {row.addons.map((addon) => <Tooltip key={addon.productId} text={`Opcional pedido: ${addon.label}. Confirme o valor com o hóspede.`}><span className="companions-badge"><Icon name="party" />{addon.label}</span></Tooltip>)}
      {row.companionsCount > 0 ? <Tooltip text={describeCompanionsCount(row.companionsCount)}><span className="companions-badge"><Icon name="users" />+{row.companionsCount}</span></Tooltip> : null}
    </>
  );
}
