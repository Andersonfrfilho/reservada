// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { formatCents, formatDateTime } from '@/lib/format';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { saveAnnotations, type CustomerSummary } from './customerRecordApi';

const MAXIMUM_TAGS = 12;

type CustomerSummaryCardProps = { readonly customerId: string; readonly summary: CustomerSummary; readonly canWrite: boolean; readonly onSaved: () => void };

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactNode {
  return <div className="record-fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

function describeEstimate(summary: CustomerSummary): ReactNode {
  return (
    <>
      <strong>{formatCents(summary.estimatedCents)}</strong> <span className="chip chip-peach">estimado</span>
      {summary.withoutPrice > 0 ? <small className="muted"> {summary.withoutPrice} sob consulta fora da soma</small> : null}
    </>
  );
}

// What exists about the client at a glance, plus the two things the team writes: tags and internal notes (saved and audited on the server).
export function CustomerSummaryCard({ customerId, summary, canWrite, onSaved }: CustomerSummaryCardProps): ReactNode {
  const toast = useToast();
  const [tags, setTags] = useState<readonly string[]>(summary.tags);
  const [notes, setNotes] = useState(summary.notes);
  const [draftTag, setDraftTag] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isDirty = notes !== summary.notes || tags.join('|') !== summary.tags.join('|');

  function handleAddTag(): void {
    const tag = draftTag.trim().replace(/,/g, ' ');
    setDraftTag('');
    if (tag === '' || tags.includes(tag) || tags.length >= MAXIMUM_TAGS) return;
    setTags([...tags, tag]);
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    handleAddTag();
  }

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      await saveAnnotations({ customerId, tags, notes });
      toast.success('Etiquetas e notas salvas.');
      onSaved();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <aside className="card record-summary" aria-label="Resumo do cliente">
      <dl className="record-facts">
        <Fact label="CPF">{summary.maskedCpf ? <span className="clients-cpf">{summary.maskedCpf}</span> : <span className="muted">Não informado</span>}</Fact>
        <Fact label="E-mail">{summary.email ? <span className="clients-email">{summary.email}</span> : <span className="muted">Não informado</span>}</Fact>
        <Fact label="Primeiro contato">{formatDateTime(summary.firstContactAt)}</Fact>
        <Fact label="Último contato">{formatDateTime(summary.lastContactAt)}</Fact>
        <Fact label="Hospedagens">{summary.stays}</Fact>
        <Fact label="Reservas">{summary.reservations}</Fact>
        <Fact label="Pedidos">{summary.orders}</Fact>
        <Fact label="Reservas e pedidos confirmados">{describeEstimate(summary)}</Fact>
      </dl>
      <section className="record-notes" aria-label="Etiquetas e notas internas">
        <h3>Etiquetas</h3>
        <ul className="record-tags">
          {tags.length === 0 ? <li className="muted">Nenhuma etiqueta</li> : tags.map((tag) => (
            <li key={tag} className="chip chip-teal">{tag}
              {canWrite ? <button type="button" className="record-tag-remove" aria-label={`Remover etiqueta ${tag}`} onClick={() => setTags(tags.filter((current) => current !== tag))}><Icon name="close" /></button> : null}
            </li>
          ))}
        </ul>
        {canWrite ? (
          <>
            <Field label="Nova etiqueta" hint="Enter para adicionar">{(control) => <input {...control} value={draftTag} maxLength={30} autoComplete="off" onChange={(event) => setDraftTag(event.target.value)} onKeyDown={handleTagKeyDown} onBlur={handleAddTag} />}</Field>
            <Field label="Notas internas" hint="Só a equipe vê">{(control) => <textarea {...control} className="record-notes-input" rows={4} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field>
            <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={!isDirty || isSaving} onClick={() => void handleSave()}><Icon name="check" />Salvar</button>
          </>
        ) : (
          <><h3>Notas internas</h3><p className={notes ? 'record-notes-text' : 'muted'}>{notes || 'Sem notas'}</p></>
        )}
      </section>
    </aside>
  );
}
