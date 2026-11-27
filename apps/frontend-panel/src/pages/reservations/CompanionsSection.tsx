// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Companion } from '@/api/types';
import { describeAgeGroup, describeCompanionsCount } from '@/lib/companions';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';

const DOCUMENT_LABEL = { cpf: 'CPF', cnpj: 'CNPJ', rg: 'RG' } as const;

type CompanionsSectionProps = { companions: readonly Companion[]; guests: number; partyLabel: string; isCompany: boolean; onEdit: () => void };

export function CompanionsSection({ companions, guests, partyLabel, isCompany, onEdit }: CompanionsSectionProps): ReactNode {
  const vacancies = guests - 1 - companions.length;
  return (
    <section className="detail-section">
      <div className="section-head">
        <h3>Acompanhantes</h3>
        <button type="button" className="btn btn-secondary btn-small" onClick={onEdit}><Icon name={companions.length === 0 ? 'plus' : 'edit'} />{companions.length === 0 ? 'Adicionar' : 'Editar'}</button>
      </div>
      {companions.length === 0 ? <p className="muted">Nenhum acompanhante informado. Reserva de {partyLabel}: {guests - 1} {guests - 1 === 1 ? 'lugar' : 'lugares'} além de quem reserva.{isCompany ? ' Em reserva de empresa, cada um precisa de documento e os adultos de celular.' : ''}</p> : (
        <>
          <ul className="companion-list">
            {companions.map((companion) => (
              <li key={companion.id}>
                <span className="companion-line"><strong>{companion.name}</strong><Chip tone={companion.ageGroup === 'child' ? 'amber' : 'teal'}>{describeAgeGroup(companion)}</Chip></span>
                {companion.documentMasked ? <small><span className="companion-label">{DOCUMENT_LABEL[companion.documentKind ?? 'rg']}</span> {companion.documentMasked}</small> : null}
                {companion.phoneFormatted ? <small><span className="companion-label">Celular</span> {companion.phoneFormatted}</small> : null}
                {companion.dietaryNotes ? <small><span className="companion-label">Restrição</span> {companion.dietaryNotes}</small> : null}
                {companion.notes ? <small><span className="companion-label">Observação</span> {companion.notes}</small> : null}
              </li>
            ))}
          </ul>
          <p className="muted companion-summary">{describeCompanionsCount(companions.length)}{vacancies > 0 ? ` · ${vacancies === 1 ? '1 lugar sem preencher' : `${vacancies} lugares sem preencher`}` : ' · todos preenchidos'}</p>
        </>
      )}
    </section>
  );
}
