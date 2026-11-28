// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { formatCompanionDocumentInput, normalizePersonName } from '@/lib/brazilianDocuments';
import { isRowEmpty, type CompanionRow, type RowErrors } from '@/lib/companionRows';
import { describeChildAge } from '@/lib/companions';
import { BIRTH_DATE_PURPOSE, childAgeMismatch } from '@/lib/birthday';
import { WELCOME_PURPOSE } from '@/lib/welcome';
import { BABY_MAXIMUM_AGE } from '@/lib/party';
import { maskPhone } from '@/lib/phoneMask';
import { AccordionItem } from '@/ui/Accordion';
import { Icon } from '@/ui/Icon';
import { Field } from '@/ui/Field';

import { BirthDateInput } from './BirthDateInput';
import { GenderSelect } from './GenderSelect';

import '@/ui/accordion.css';

// A group of thirty would be thirty sections: the first ones show, the rest open on request (or when one has a problem).
const VISIBLE_LIMIT = 12;

type CompanionsAccordionProps = {
  rows: readonly CompanionRow[];
  // Months of each child under 1 year (party order), for the baby titles.
  months?: readonly string[];
  errors: Readonly<Record<number, RowErrors>>;
  isCompany: boolean;
  // Check-in of the reservation: lets the form warn when a child's birth date does not match the age of the booking.
  checkIn?: string | undefined;
  onChange: (rows: readonly CompanionRow[]) => void;
};

type PersonKind = 'adult' | 'child' | 'baby';

function kindOf(row: CompanionRow): PersonKind {
  if (row.ageGroup === 'adult') return 'adult';
  return row.childAge !== '' && Number(row.childAge) <= BABY_MAXIMUM_AGE ? 'baby' : 'child';
}

// "Acompanhante 1 — Adulto", "Criança 1 — 6 anos", "Bebê 1 — 8 meses" (babies and children are numbered apart).
function titleOf(params: { row: CompanionRow; rows: readonly CompanionRow[]; months: readonly string[] }): string {
  const { row } = params;
  const kind = kindOf(row);
  if (kind === 'adult') return `Acompanhante ${row.slot + 1} — Adulto`;
  const ordinal = params.rows.filter((other) => other.ageGroup === 'child' && other.slot <= row.slot && kindOf(other) === kind).length;
  const months = params.months[row.slot] ?? '';
  const age = row.childAge === '' ? 'idade não informada' : describeChildAge({ age: Number(row.childAge), months: months === '' ? null : Number(months) });
  return `${kind === 'baby' ? 'Bebê' : 'Criança'} ${ordinal} — ${age}`;
}

function childWarning(params: { row: CompanionRow; checkIn: string | undefined }): string | undefined {
  const { row, checkIn } = params;
  if (row.ageGroup !== 'child' || row.birthDate === '' || row.childAge === '' || checkIn === undefined) return undefined;
  return childAgeMismatch({ birthDate: row.birthDate, childAge: Number(row.childAge), checkIn }) ? 'Confira: a data não bate com a idade informada para esta criança.' : undefined;
}

// One collapsible section per person besides the booker, from the counts; all optional unless the booking is for a company.
export function CompanionsAccordion({ rows, months = [], errors, isCompany, checkIn, onChange }: CompanionsAccordionProps): ReactNode {
  const [openKeys, setOpenKeys] = useState<ReadonlySet<number>>(new Set());
  const [isShowingAll, setIsShowingAll] = useState(false);
  const errorKeys = Object.keys(errors).join(',');

  useEffect(() => {
    const failing = Object.keys(errors).map(Number);
    if (failing.length > 0) setOpenKeys((current) => new Set([...current, ...failing]));
  }, [errorKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  function patch(key: number, change: Partial<CompanionRow>): void {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }

  function toggle(key: number): void {
    setOpenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderDocument(row: CompanionRow): ReactNode {
    const label = row.ageGroup === 'child' ? 'Documento da criança (CPF ou RG)' : 'Documento (CPF ou RG)';
    if (row.storedDocumentMasked !== null && !row.isReplacingDocument) {
      return (
        <Field label={label} hint="Guardado: só os últimos números aparecem.">
          {(props) => (
            <span className="document-stored">
              <input {...props} value={row.storedDocumentMasked ?? ''} readOnly />
              <button type="button" className="btn btn-secondary btn-small" onClick={() => patch(row.key, { isReplacingDocument: true, document: '' })}>Trocar</button>
            </span>
          )}
        </Field>
      );
    }
    return (
      <Field label={label} error={errors[row.key]?.document}>
        {(props) => <input {...props} value={row.document} maxLength={30} autoComplete="off" spellCheck={false} onChange={(event) => patch(row.key, { document: formatCompanionDocumentInput(event.target.value) })} />}
      </Field>
    );
  }

  if (rows.length === 0) return <p className="muted">Só quem reserva: não há outras pessoas além dele.</p>;
  const hasHidden = !isShowingAll && rows.length > VISIBLE_LIMIT;
  const failingKeys = new Set(Object.keys(errors).map(Number));
  const visibleRows = hasHidden ? rows.filter((row, position) => position < VISIBLE_LIMIT || failingKeys.has(row.key)) : rows;
  const filled = rows.filter((row) => !isRowEmpty(row)).length;
  return (
    <section className="companions-accordion" aria-label="Acompanhantes">
      <p className="muted">{isCompany
        ? 'Reserva em nome de empresa: cada pessoa precisa de nome e documento (crianças também) e os adultos de celular.'
        : `Opcional: ${filled} de ${rows.length} preenchido${filled === 1 ? '' : 's'}. Abra cada pessoa para informar nome, restrição alimentar e observação.`}</p>
      <ul className="accordion-list">
        {visibleRows.map((row) => {
          const found = errors[row.key];
          const isFilled = !isRowEmpty(row);
          return (
            <AccordionItem key={row.key} title={titleOf({ row, rows, months })} summary={row.name.trim() || undefined} icon={{ adult: 'contact', child: 'child', baby: 'baby' }[kindOf(row)] as 'contact' | 'child' | 'baby'} isOpen={openKeys.has(row.key)} onToggle={() => toggle(row.key)}
              status={found !== undefined ? { label: 'Falta', tone: 'error' } : isFilled ? { label: 'Preenchido', tone: 'done' } : { label: isCompany ? 'Obrigatório' : 'Opcional', tone: 'neutral' }}>
              <div className="form-grid">
                <div className="is-wide">
                  <Field label="Nome" error={found?.name}>
                    {(props) => <input {...props} value={row.name} maxLength={120} onBlur={() => patch(row.key, { name: normalizePersonName(row.name) })} onChange={(event) => patch(row.key, { name: event.target.value })} />}
                  </Field>
                </div>
                {isCompany ? renderDocument(row) : null}
                {isCompany && row.ageGroup === 'adult' ? (
                  <Field label="Celular" error={found?.phone}>
                    {(props) => <input {...props} type="tel" inputMode="tel" placeholder="(00) 00000-0000" maxLength={15} autoComplete="off" value={row.phone} onChange={(event) => patch(row.key, { phone: maskPhone(event.target.value) })} />}
                  </Field>
                ) : null}
                <Field label="Gênero (opcional)" hint={WELCOME_PURPOSE}>
                  {(props) => <GenderSelect id={props.id} label="Gênero" value={row.gender} onChange={(gender) => patch(row.key, { gender })} />}
                </Field>
                <Field label="Data de nascimento (opcional)" hint={childWarning({ row, checkIn }) ?? BIRTH_DATE_PURPOSE}>
                  {(props) => <BirthDateInput id={props.id} value={row.birthDate} describedBy={props['aria-describedby']} onChange={(birthDate) => patch(row.key, { birthDate })} />}
                </Field>
                <Field label="Restrição alimentar (opcional)">
                  {(props) => <input {...props} value={row.dietaryNotes} maxLength={200} onChange={(event) => patch(row.key, { dietaryNotes: event.target.value })} />}
                </Field>
                <Field label="Observação (opcional)">
                  {(props) => <input {...props} value={row.notes} maxLength={300} onChange={(event) => patch(row.key, { notes: event.target.value })} />}
                </Field>
              </div>
            </AccordionItem>
          );
        })}
      </ul>
      {hasHidden ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setIsShowingAll(true)}><Icon name="users" />Mostrar as outras {rows.length - VISIBLE_LIMIT} pessoas</button> : null}
    </section>
  );
}
