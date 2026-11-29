// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ContentProvider, MarkdownEditor } from '@adatechnology/content-ui';
import type { ReactNode } from 'react';

import type { AboutPage } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';
import { TranslationsField } from '@/translations/TranslationsField';

import '@adatechnology/content-ui/styles.css';

export const EMPTY_ABOUT: AboutPage = { isEnabled: false, title: '', summary: '', body: '' };

type AboutEditorProps = { readonly value: AboutPage | undefined; readonly error: string | undefined; readonly onChange: (about: AboutPage) => void };

// "Nossa história" page of the site: the long story of the company in markdown (the toolbar of the blog editor).
export function AboutEditor({ value, error, onChange }: AboutEditorProps): ReactNode {
  const about = value ?? EMPTY_ABOUT;
  return (
    <section className="card" data-preview-field="about">
      <h2>Nossa história</h2>
      <p className="muted">Página própria no site, com link no topo e no rodapé quando ligada.</p>
      <Toggle label="Mostrar a página no site" isChecked={about.isEnabled} onChange={(isEnabled) => onChange({ ...about, isEnabled })} />
      <div className="form-grid">
        <div className="is-wide"><Field label="Título" hint="Ex.: Nossa história">{(props) => <input {...props} maxLength={120} value={about.title} onChange={(event) => onChange({ ...about, title: event.target.value })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="about.title" label="Título da página Nossa história" />
        <div className="is-wide"><Field label="Resumo" hint="Uma ou duas frases no topo da página.">{(props) => <textarea {...props} rows={2} maxLength={400} value={about.summary} onChange={(event) => onChange({ ...about, summary: event.target.value })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="about.summary" label="Resumo da página Nossa história" />
      </div>
      <div className={error ? 'field has-error' : 'field'}>
        <span className="field-label" id="about-body-label">Texto</span>
        <ContentProvider>
          <MarkdownEditor value={about.body} onChange={(body) => onChange({ ...about, body })} labelledBy="about-body-label" describedBy="about-body-hint" />
        </ContentProvider>
        {error ? <small id="about-body-hint" className="field-error">{error}</small> : <small id="about-body-hint">Use títulos (##) para dividir em seções.</small>}
      </div>
    </section>
  );
}
