// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const BASIS_POINTS_PER_UNIT = 10_000;
// A markup above this is almost surely a typo (the price on the portals would be double); the gross-up grows without bound near 100%.
export const PORTAL_MARKUP_MAXIMUM_BASIS_POINTS = 5000;
export const PORTAL_COMMISSION_MAXIMUM_BASIS_POINTS = 5000;

// Reference commissions (2026-12), shown and editable by the team; the real ones come from each portal's contract.
export const PORTAL_COMMISSION_DEFAULTS = [
  { portal: 'airbnb', label: 'Airbnb', defaultBasisPoints: 1600, note: '' },
  { portal: 'booking_com', label: 'Booking.com', defaultBasisPoints: 1500, note: 'No programa Preferencial é 18%.' },
  { portal: 'despegar', label: 'Decolar', defaultBasisPoints: 1500, note: 'Parceiro novo não paga comissão nos 6 primeiros meses (desde ago/2026).' },
  { portal: 'expedia', label: 'Expedia', defaultBasisPoints: null, note: 'Varia por contrato.' },
] as const;
export const PORTAL_COMMISSION_KEYS: readonly string[] = PORTAL_COMMISSION_DEFAULTS.map((entry) => entry.portal);
