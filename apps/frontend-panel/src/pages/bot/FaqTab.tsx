// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { createFaq, deleteFaq, listFaq, updateFaq } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { FaqEntry, FaqInput } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field, Toggle } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { TagInput } from './TagInput';

function FaqForm({ entry, nextPosition, onClose, onSaved }: { entry?: FaqEntry; nextPosition: number; onClose: () => void; onSaved: () => void }): ReactNode {
  const toast = useToast();
  const [question, setQuestion] = useState(entry?.question ?? '');
  const [answer, setAnswer] = useState(entry?.answer ?? '');
  const [keywords, setKeywords] = useState<string[]>(entry?.keywords ?? []);
  const [isActive, setIsActive] = useState(entry?.isActive ?? true);
  const [errors, setErrors] = useState<{ question?: string; answer?: string; keywords?: string }>({});
  const [apiError, setApiError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found: typeof errors = {};
    if (!question.trim()) found.question = 'Informe a pergunta.';
    if (!answer.trim()) found.answer = 'Escreva a resposta.';
    if (keywords.length === 0) found.keywords = 'Adicione ao menos uma palavra-chave.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input: FaqInput = { question: question.trim(), answer: answer.trim(), keywords, isActive, position: entry?.position ?? nextPosition };
    setIsSaving(true);
    setApiError(undefined);
    try {
      if (entry) await updateFaq(entry.id, input);
      else await createFaq(input);
      toast.success('Pergunta salva.');
      onSaved();
    } catch (caught) {
      setApiError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={entry ? 'Editar pergunta' : 'Nova pergunta'} onClose={onClose}>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <Field label="Pergunta" error={errors.question}>{(props) => <input {...props} value={question} onChange={(event) => setQuestion(event.target.value)} />}</Field>
        <Field label="Resposta" error={errors.answer} hint="Use *negrito* e _itálico_ como no WhatsApp.">{(props) => <textarea {...props} value={answer} onChange={(event) => setAnswer(event.target.value)} />}</Field>
        <TagInput label="Palavras-chave" hint={errors.keywords ?? 'O robô responde quando a mensagem tiver alguma delas (sem acento nem caixa).'} tags={keywords} onChange={setKeywords} />
        <Toggle label="Ativa" isChecked={isActive} onChange={setIsActive} />
        {apiError ? <p className="form-error" role="alert">{apiError}</p> : null}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function FaqTab(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const list = useResource(listFaq, []);
  const [editing, setEditing] = useState<FaqEntry | 'new' | undefined>(undefined);
  const entries = [...(list.data ?? [])].sort((first, second) => first.position - second.position);

  async function handleToggle(entry: FaqEntry, isActive: boolean): Promise<void> {
    try {
      const { id, ...input } = entry;
      void id;
      await updateFaq(entry.id, { ...input, isActive });
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  async function handleDelete(entry: FaqEntry): Promise<void> {
    const isConfirmed = await confirm({ title: 'Excluir esta pergunta?', message: entry.question, confirmLabel: 'Excluir' });
    if (!isConfirmed) return;
    try {
      await deleteFaq(entry.id);
      toast.success('Pergunta excluída.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  if (list.isLoading && !list.data) return <LoadingState />;
  if (list.error && !list.data) return <ErrorState message={list.error} onRetry={list.reload} />;

  return (
    <>
      <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Nova pergunta</button></div>
      {entries.length === 0 ? <EmptyState title="Nenhuma pergunta cadastrada" hint="Cadastre as dúvidas mais comuns para o robô responder sozinho." /> : null}
      <div className="list-rows">
        {entries.map((entry) => (
          <div key={entry.id} className={entry.isActive ? 'list-row' : 'list-row is-paused'}>
            <span aria-hidden="true" />
            <div className="list-row-main">
              <strong>{entry.question}</strong><small>{entry.answer}</small>
              <span className="row">{entry.keywords.map((keyword) => <Chip key={keyword} tone="teal">{keyword}</Chip>)}</span>
            </div>
            <div className="list-row-actions">
              <Toggle label="Ativa" isChecked={entry.isActive} onChange={(value) => void handleToggle(entry, value)} />
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(entry)}>Editar</button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleDelete(entry)}>Excluir</button>
            </div>
          </div>
        ))}
      </div>
      {editing ? <FaqForm {...(editing === 'new' ? {} : { entry: editing })} nextPosition={entries.length} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); list.reload(); }} /> : null}
    </>
  );
}
