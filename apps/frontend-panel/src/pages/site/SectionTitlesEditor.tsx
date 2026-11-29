// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { GalleryPresentation, NewsPresentation } from '@/api/types';
import { TranslationsField } from '@/translations/TranslationsField';
import { Field } from '@/ui/Field';

type SectionTitlesEditorProps = {
  readonly news: NewsPresentation | undefined;
  readonly gallery: GalleryPresentation | undefined;
  readonly onChange: (next: { news: NewsPresentation; gallery: GalleryPresentation }) => void;
};

export function SectionTitlesEditor({ news, gallery, onChange }: SectionTitlesEditorProps): ReactNode {
  const currentNews = news ?? { title: '' };
  const currentGallery = gallery ?? { title: '' };
  return (
    <section className="card" data-preview-field="photos.gallery">
      <h2>Nomes das seções</h2>
      <p className="muted">Vazio mantém o texto padrão do site, no idioma do visitante.</p>
      <div className="form-grid">
        <Field label="Nome da seção de novidades" hint="Ex.: Notícias, Blog, Mural. Aparece no menu, no rodapé e na página. Sem nenhuma novidade publicada, o link some.">
          {(props) => <input {...props} maxLength={60} value={currentNews.title} onChange={(event) => onChange({ news: { title: event.target.value }, gallery: currentGallery })} />}
        </Field>
        <TranslationsField entityType="site" entityKey="site" path="news.title" label="Nome da seção de novidades" />
        <Field label="Título da galeria de fotos" hint="Substitui o nome da seção (“Galeria” e o título) acima das fotos da página inicial.">
          {(props) => <input {...props} maxLength={80} value={currentGallery.title} onChange={(event) => onChange({ news: currentNews, gallery: { title: event.target.value } })} />}
        </Field>
        <TranslationsField entityType="site" entityKey="site" path="gallery.title" label="Título da galeria de fotos" />
      </div>
    </section>
  );
}
