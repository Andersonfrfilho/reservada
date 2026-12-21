// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import { listPackages } from '@/api/catalogApi';
import { getPhotos, type PhotoKind } from '@/api/photosApi';
import type { SiteSegmentSetting } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { TranslationsField } from '@/translations/TranslationsField';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';

import { MAXIMUM_SEGMENTS, SEGMENT_LIMITS, moveSegment, newSegment, orphanPackageIds, seoHint, slugFromTitle, validateSegments } from './segmentsModel';

const NO_PHOTO = 'none';
const PHOTO_KIND_LABELS: Readonly<Record<PhotoKind, string>> = { hero: 'Abertura', gallery: 'Galeria', restaurant: 'Restaurante', common: 'Comuns' };
const CATEGORY_LABELS = { lodging: 'Hospedagem', event: 'Evento' } as const;

type SegmentsEditorProps = {
  readonly value: readonly SiteSegmentSetting[] | undefined;
  readonly errors: Readonly<Record<string, string>>;
  readonly onChange: (next: SiteSegmentSetting[]) => void;
};

function Counter({ length, limit }: { readonly length: number; readonly limit: number }): ReactNode {
  return <small className="muted" aria-live="off">{length} de {limit} letras</small>;
}

// Landing pages of the site by theme ("Casamentos", "Hospedagem de fim de semana"): each one has its own address, texts for search engines and the packages it lists.
export function SegmentsEditor({ value, errors, onChange }: SegmentsEditorProps): ReactNode {
  const segments = value ?? [];
  const packages = useResource(listPackages, []);
  const photos = useResource(getPhotos, []);
  const packageOptions = useMemo<SelectOption[]>(() => (packages.data ?? []).map((entry) => ({ id: entry.id, label: `${entry.name} · ${CATEGORY_LABELS[entry.category]}` })), [packages.data]);
  const knownPackageIds = useMemo(() => new Set((packages.data ?? []).map((entry) => entry.id)), [packages.data]);
  const photoOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = [{ id: NO_PHOTO, label: 'Sem foto (usa o símbolo da marca)' }];
    if (!photos.data) return options;
    for (const kind of Object.keys(PHOTO_KIND_LABELS) as PhotoKind[]) photos.data[kind].forEach((photo, index) => options.push({ id: photo.id, label: `${PHOTO_KIND_LABELS[kind]} ${index + 1}${photo.altText ? ` · ${photo.altText}` : ''}`, group: PHOTO_KIND_LABELS[kind] }));
    return options;
  }, [photos.data]);
  const photoUrlById = useMemo(() => new Map(Object.values(photos.data ?? {}).flat().map((photo) => [photo.id, photo.url])), [photos.data]);
  const isLoading = packages.isLoading || photos.isLoading;
  // The address is checked when the owner leaves the field and, once touched, while typing; same rule and text as saving.
  const [touchedSlugs, setTouchedSlugs] = useState<ReadonlySet<string>>(new Set());
  const liveErrors = useMemo(() => validateSegments(segments), [segments]);

  const patch = (index: number, change: Partial<SiteSegmentSetting>): void => onChange(segments.map((segment, position) => (position === index ? { ...segment, ...change } : segment)));
  const setImage = (index: number, imageId: string): void => {
    const { imageId: _removed, ...rest } = segments[index] as SiteSegmentSetting;
    onChange(segments.map((segment, position) => (position === index ? (imageId === NO_PHOTO ? rest : { ...rest, imageId }) : segment)));
  };

  return (
    <section className="card" data-preview-field="segments">
      <h2>Segmentos</h2>
      <p className="muted">Páginas do site por assunto (ex.: casamentos, fim de semana), cada uma com endereço, textos para o Google e os pacotes que mostra. Só aparecem no site depois de ligadas e salvas. Até {MAXIMUM_SEGMENTS}.</p>
      {packages.error || photos.error ? <p className="field-error" role="alert">Não foi possível carregar {packages.error ? 'os pacotes' : 'as fotos'}. Recarregue a página.</p> : null}
      <div className="item-list">
        {segments.map((segment, index) => {
          const key = (name: string): string => `segments.${index}.${name}`;
          const photoValue = segment.imageId !== undefined && photoUrlById.has(segment.imageId) ? segment.imageId : NO_PHOTO;
          // Packages deleted from the catalog after the segment was saved: shown so the owner sees (and removes) what no longer exists.
          const orphanCount = packages.data === undefined ? 0 : orphanPackageIds(segment, knownPackageIds).length;
          const titleHint = seoHint('title', segment.seoTitle.length);
          const descriptionHint = seoHint('description', segment.seoDescription.length);
          return (
            <fieldset className="item-row segment-row" key={segment.id} aria-label={`Segmento ${index + 1}${segment.title ? `: ${segment.title}` : ''}`}>
              <div className="segment-toolbar">
                <Toggle label={segment.isEnabled ? 'Ligado no site' : 'Desligado'} isChecked={segment.isEnabled} onChange={(isEnabled) => patch(index, { isEnabled })} />
                <span className="segment-actions">
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Subir segmento ${index + 1}`} disabled={index === 0} onClick={() => onChange(moveSegment(segments, index, -1))}><span className="segment-flip"><Icon name="chevron-down" /></span></button>
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Descer segmento ${index + 1}`} disabled={index === segments.length - 1} onClick={() => onChange(moveSegment(segments, index, 1))}><Icon name="chevron-down" /></button>
                  <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover segmento ${index + 1}`} onClick={() => onChange(segments.filter((_, position) => position !== index))}><Icon name="trash" /></button>
                </span>
              </div>
              <div className="form-grid">
                <Field label="Título" hint={`${segment.title.length} de ${SEGMENT_LIMITS.title} letras. Aparece no menu e no topo da página.`} error={errors[key('title')]}>
                  {(props) => <input {...props} maxLength={SEGMENT_LIMITS.title} value={segment.title} onChange={(event) => patch(index, { title: event.target.value, ...(segment.slug === '' ? { slug: slugFromTitle(event.target.value) } : {}) })} />}
                </Field>
                <Field label="Endereço da página" hint={segment.slug ? `Fica em /${segment.slug}. Minúsculas, números e hífen.` : 'Ex.: casamentos. Fica em /casamentos.'} error={errors[key('slug')] ?? (touchedSlugs.has(segment.id) ? liveErrors[key('slug')] : undefined)}>
                  {(props) => <input {...props} maxLength={40} autoCapitalize="none" spellCheck={false} value={segment.slug} onBlur={() => setTouchedSlugs((current) => new Set(current).add(segment.id))} onChange={(event) => patch(index, { slug: event.target.value.toLowerCase() })} />}
                </Field>
                <TranslationsField entityType="segment" entityKey={segment.id} path="title" label={`Título do segmento ${index + 1}`} />
                <div className="is-wide">
                  <Field label="Introdução" hint={`${segment.intro.length} de ${SEGMENT_LIMITS.intro} letras. Texto de abertura da página.`} error={errors[key('intro')]}>
                    {(props) => <textarea {...props} rows={3} maxLength={SEGMENT_LIMITS.intro} value={segment.intro} onChange={(event) => patch(index, { intro: event.target.value })} />}
                  </Field>
                  <TranslationsField entityType="segment" entityKey={segment.id} path="intro" label={`Introdução do segmento ${index + 1}`} />
                </div>
                <div>
                  <Field label="Título para o Google" hint={titleHint.text} error={errors[key('seoTitle')]}>
                    {(props) => <input {...props} maxLength={SEGMENT_LIMITS.seoTitle} value={segment.seoTitle} onChange={(event) => patch(index, { seoTitle: event.target.value })} />}
                  </Field>
                  <Counter length={segment.seoTitle.length} limit={SEGMENT_LIMITS.seoTitle} />
                  <TranslationsField entityType="segment" entityKey={segment.id} path="seoTitle" label={`Título para o Google, segmento ${index + 1}`} />
                </div>
                <div>
                  <Field label="Descrição para o Google" hint={descriptionHint.text} error={errors[key('seoDescription')]}>
                    {(props) => <textarea {...props} rows={3} maxLength={SEGMENT_LIMITS.seoDescription} value={segment.seoDescription} onChange={(event) => patch(index, { seoDescription: event.target.value })} />}
                  </Field>
                  <Counter length={segment.seoDescription.length} limit={SEGMENT_LIMITS.seoDescription} />
                  <TranslationsField entityType="segment" entityKey={segment.id} path="seoDescription" label={`Descrição para o Google, segmento ${index + 1}`} />
                </div>
                {isLoading ? (
                  <div className="is-wide"><span className="skeleton" style={{ height: 48 }} role="status" aria-label="Carregando pacotes e fotos" /></div>
                ) : (
                  <>
                    <Field label="Pacotes mostrados" hint="Hospedagem e evento, na ordem do site. Pacote pausado não aparece." error={errors[key('packageIds')]}>
                      {(props) => <MultiSelectMenu id={props.id} label="Pacotes do segmento" options={packageOptions} values={segment.packageIds} emptyLabel="Nenhum pacote" onChange={(packageIds) => patch(index, { packageIds })} />}
                    </Field>
                    {orphanCount > 0 ? (
                      <div className="is-wide field-error" role="alert">
                        {orphanCount === 1 ? '1 pacote deste segmento não existe mais no catálogo.' : `${orphanCount} pacotes deste segmento não existem mais no catálogo.`}{' '}
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => patch(index, { packageIds: segment.packageIds.filter((id) => knownPackageIds.has(id)) })}>Remover da lista</button>
                      </div>
                    ) : null}
                    <Field label="Foto do segmento" hint="Escolha entre as fotos já enviadas em Fotos do site." error={errors[key('imageId')]}>
                      {(props) => (
                        <>
                          <SelectMenu id={props.id} label="Foto do segmento" options={photoOptions} value={photoValue} onChange={(imageId) => setImage(index, imageId)} />
                          {photoValue !== NO_PHOTO ? <img className="segment-photo" src={photoUrlById.get(photoValue)} alt="" width={96} height={64} /> : null}
                        </>
                      )}
                    </Field>
                  </>
                )}
              </div>
            </fieldset>
          );
        })}
      </div>
      {segments.length < MAXIMUM_SEGMENTS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange([...segments, newSegment()])}><Icon name="plus" />Adicionar segmento</button> : null}
    </section>
  );
}
