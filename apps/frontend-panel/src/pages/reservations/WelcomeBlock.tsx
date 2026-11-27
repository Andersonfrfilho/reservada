// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Companion } from '@/api/types';
import { formatIsoDate } from '@/lib/format';
import { GENDER_LABEL, OCCASION_KIND, OCCASION_LABEL, type WelcomeBody } from '@/lib/welcome';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';

type WelcomeBlockProps = { welcome: WelcomeBody; companions: readonly Companion[] };

function describeOccasion(welcome: WelcomeBody): string | undefined {
  if (welcome.occasionKind === null) return undefined;
  const label = OCCASION_LABEL[welcome.occasionKind];
  if (welcome.occasionKind === OCCASION_KIND.OTHER) return `${label}: ${welcome.occasionNote ?? ''}`;
  return `${label}${welcome.occasionNote ? ` (${welcome.occasionNote})` : ''}${welcome.occasionDate ? ` · ${formatIsoDate(welcome.occasionDate)}` : ''}`;
}

// What the welcome surprise is prepared from; only on the detail, never in lists or exports.
export function WelcomeBlock({ welcome, companions }: WelcomeBlockProps): ReactNode {
  const occasion = describeOccasion(welcome);
  const genders = [
    ...(welcome.bookerGender ? [`Quem reserva: ${GENDER_LABEL[welcome.bookerGender]}`] : []),
    ...companions.filter((companion) => companion.gender).map((companion) => `${companion.name}: ${GENDER_LABEL[companion.gender ?? 'other']}`),
  ];
  return (
    <section className="detail-section">
      <div className="section-head"><h3><Icon name="sparkles" /> Surpresa de boas-vindas</h3><Chip tone="green">Surpresa</Chip></div>
      <dl className="detail-grid">
        {occasion ? <div><dt>Ocasião</dt><dd>{occasion}</dd></div> : null}
        {welcome.lovesNote ? <div><dt>Ama</dt><dd>{welcome.lovesNote}</dd></div> : null}
        {genders.length > 0 ? <div className="is-wide"><dt>Gênero (opcional, só para a surpresa)</dt><dd>{genders.join(' · ')}</dd></div> : null}
      </dl>
    </section>
  );
}
