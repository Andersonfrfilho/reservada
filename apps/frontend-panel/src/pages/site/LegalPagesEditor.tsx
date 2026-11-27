// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ContentProvider, MarkdownContent, MarkdownEditor } from '@adatechnology/content-ui';
import { useEffect, useState, type ReactNode } from 'react';

import { getLegalPages, saveLegalPage, type StaffLegalPage } from '@/api/legalApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { useToast } from '@/ui/Toast';

import '@adatechnology/content-ui/styles.css';

type LegalPageCardProps = { readonly page: StaffLegalPage; readonly onSaved: (page: StaffLegalPage) => void };

function LegalPageCard({ page, onSaved }: LegalPageCardProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState(page.body);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  useEffect(() => setDraft(page.body), [page.body]);
  const isDirty = draft.trim() !== page.body.trim();
  const labelId = `legal-${page.kind}-label`;

  async function handleSave(body: string): Promise<void> {
    setIsSaving(true);
    try {
      onSaved(await saveLegalPage({ kind: page.kind, body }));
      toast.success(body.trim() === '' ? 'Voltou ao texto padrão.' : 'Texto salvo.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="legal-page-card" data-preview-field={`legal-${page.kind}`}>
      <h3 id={labelId}>{page.title} <small className="muted">/{page.slug}</small></h3>
      <p className="muted">
        {page.isCustom ? `Texto próprio, atualizado em ${page.updatedLabel}.` : `Usando o texto padrão (revisado em ${page.updatedLabel}), preenchido com os dados da empresa.`}
      </p>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={() => setDraft(page.templateMarkdown)}>Começar do texto padrão</button>
        <button type="button" className="btn btn-secondary" aria-pressed={isPreviewing} onClick={() => setIsPreviewing((current) => !current)}>{isPreviewing ? 'Editar' : 'Ver como fica'}</button>
      </div>
      <ContentProvider>
        {isPreviewing
          ? <MarkdownContent markdown={draft.trim() === '' ? page.templateMarkdown : draft} className="legal-preview" />
          : <MarkdownEditor value={draft} onChange={setDraft} labelledBy={labelId} describedBy={`${labelId}-hint`} />}
      </ContentProvider>
      <small id={`${labelId}-hint`}>Campo vazio = texto padrão. Os dados da empresa entram sozinhos pelos códigos {'{{nome}}'} da lista acima.</small>
      <div className="form-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !isDirty} onClick={() => void handleSave(draft)}>{isSaving ? 'Salvando…' : 'Salvar este texto'}</button>
        {page.isCustom ? <button type="button" className="btn btn-secondary" disabled={isSaving} onClick={() => void handleSave('')}>Voltar ao texto padrão</button> : null}
      </div>
    </div>
  );
}

// Privacy policy, terms of use and data-deletion page the site serves at /privacidade, /termos and /exclusao-de-dados (needed by Meta's app review).
export function LegalPagesEditor(): ReactNode {
  const resource = useResource(getLegalPages, []);
  const { data } = resource;

  function handleSaved(saved: StaffLegalPage): void {
    if (data) resource.setData({ ...data, pages: data.pages.map((page) => (page.kind === saved.kind ? saved : page)) });
  }

  return (
    <section className="card" data-preview-field="legal">
      <h2>Páginas legais</h2>
      <p className="muted">Política de Privacidade, Termos de Uso e Exclusão de dados ficam públicas no site e têm link no rodapé. Já vêm prontas, com os dados da empresa; edite só se quiser um texto próprio.</p>
      {resource.error && !data ? <p role="alert" className="field-error">{resource.error}</p> : null}
      {data ? (
        <>
          <details className="legal-placeholders">
            <summary>Códigos que você pode usar no texto</summary>
            <ul>{data.placeholders.map((placeholder) => <li key={placeholder.name}><code>{`{{${placeholder.name}}}`}</code> — {placeholder.description}</li>)}</ul>
          </details>
          {data.pages.map((page) => <LegalPageCard key={page.kind} page={page} onSaved={handleSaved} />)}
        </>
      ) : null}
    </section>
  );
}

