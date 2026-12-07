// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { IntegrationPortal, PortalStatus, ProductIntegration, PushState } from '@/api/integrationsApi';
import type { ChipTone } from '@/ui/Chip';

export const PORTAL_COLUMNS: readonly { readonly id: IntegrationPortal; readonly label: string }[] = [
  { id: 'booking_com', label: 'Booking' }, { id: 'airbnb', label: 'Airbnb' }, { id: 'expedia', label: 'Expedia' }, { id: 'despegar', label: 'Decolar' },
];

export type Pill = { readonly tone: ChipTone; readonly label: string; readonly tooltip: string };

function formatDay(isoInstant: string): string {
  const date = new Date(isoInstant);
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

// The portal is known from the bookings received (Beds24 does not report which portals list a room), so each state says exactly that.
export function describePortalStatus(status: PortalStatus): Pill {
  if (status.state === 'not_linked') return { tone: 'amber', label: 'Não ligado', tooltip: 'Produto não ligado à Beds24' };
  if (status.state === 'receiving') return { tone: 'green', label: 'Recebendo', tooltip: `Última reserva em ${status.lastBookingAt ? formatDay(status.lastBookingAt) : 'data não registrada'}` };
  return { tone: 'gray', label: 'Sem reservas', tooltip: status.lastBookingAt ? `Última reserva em ${formatDay(status.lastBookingAt)}, há mais de 90 dias` : 'Sem reservas ainda' };
}

const PUSH_PILL: Readonly<Record<PushState, { readonly tone: ChipTone; readonly label: string }>> = {
  ok: { tone: 'green', label: 'Enviado' }, error: { tone: 'red', label: 'Com erro' }, never: { tone: 'gray', label: 'Ainda não enviou' }, not_linked: { tone: 'amber', label: 'Não ligado' },
};

export function describePushState(product: ProductIntegration): { readonly tone: ChipTone; readonly label: string } {
  return PUSH_PILL[product.lastPush.state];
}

export function countDivergences(product: ProductIntegration): number {
  return product.priceMismatchCount + product.unpricedArrivalCount;
}

export function describeDivergences(product: ProductIntegration): string {
  const parts = [
    product.priceMismatchCount > 0 ? `${product.priceMismatchCount} ${product.priceMismatchCount === 1 ? 'entrada com preço diferente' : 'entradas com preço diferente'}` : '',
    product.unpricedArrivalCount > 0 ? `${product.unpricedArrivalCount} ${product.unpricedArrivalCount === 1 ? 'entrada fechada' : 'entradas fechadas'} sem preço` : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Sem divergências';
}
