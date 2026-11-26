// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageInput } from '@/modules/catalog/packages.service';

// PROTOTYPE DEMO DATA (docs/preview/assets/data.js + offer-lodging.js): names, capacities, blurbs and prices of the
// five chalets are the prototype's, not the client's. Replace with the client's real data in the panel (Produtos).
const CHALET_COMMON = 'Café colonial, banheiro com chuveiro, frigobar e ar-condicionado ou ventilador.';
const CHALET_NOTES = [
  'Pet não permitido nos chalés',
  'Sinal de 30% por Pix',
  'Sexta, sábado, feriado e véspera: +20%',
  'Check-in a partir das 14h · check-out até as 11h',
].join('\n');

type PrototypeChalet = PackageInput & { readonly photoFile: string };

function buildChalet(params: { readonly number: number; readonly capacity: number; readonly priceCents: number; readonly blurb: string }): PrototypeChalet {
  return {
    category: 'lodging', name: `Chalé ${params.number}`, priceCents: params.priceCents, priceNote: 'por noite · sex e sáb +20%',
    includes: CHALET_COMMON, capacity: `até ${params.capacity} hóspedes`, notes: CHALET_NOTES, description: params.blurb,
    position: params.number + 1, isPaused: false, photoFile: `chale${params.number}.webp`,
  };
}

export const SEED_PROTOTYPE_CHALETS: readonly PrototypeChalet[] = [
  buildChalet({ number: 1, capacity: 4, priceCents: 48_000, blurb: 'Térreo e totalmente acessível, com banheiro adaptado.' }),
  buildChalet({ number: 2, capacity: 2, priceCents: 42_000, blurb: 'Refúgio de casal com banheira e vista para o pomar.' }),
  buildChalet({ number: 3, capacity: 4, priceCents: 48_000, blurb: 'Ideal para família: dois ambientes e varanda com rede.' }),
  buildChalet({ number: 4, capacity: 5, priceCents: 48_000, blurb: 'O maior dos chalés, com mezanino e lareira.' }),
  buildChalet({ number: 5, capacity: 2, priceCents: 42_000, blurb: 'Casal, com deck privativo de frente para a mata.' }),
];
