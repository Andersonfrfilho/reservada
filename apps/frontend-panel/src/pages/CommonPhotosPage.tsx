// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { Link } from 'react-router-dom';

import { loadPackageRules } from '@/api/packageRulesApi';
import { movePhotos, removePhotos, reorderPhotos } from '@/api/photosApi';
import { useResource } from '@/hooks/useResource';
import { ImageGalleryManager } from '@/ui/ImageGalleryManager';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import '@/styles/settings.css';

import { COMMON_PHOTOS_PER_PAGE, describeUsage, filterPhotos, mergeVisibleOrder, pageSlice, usageOf } from './site/commonPhotos/commonPhotosModel';
import { toGalleryImage } from './site/PhotosEditor';
import { PHOTO_ACCEPTED_TYPES, PHOTO_BYTES_LIMIT, usePhotoAreaActions } from './site/usePhotoAreaActions';

const MAXIMUM_COMMON_PHOTOS = 200;
const TITLE = 'Fotos comuns';

// The library of photos shared by many packages: each package says, in Cardápio e pacotes > Regras dos pacotes, whether it uses all of them or just some.
export function CommonPhotosPage(): ReactNode {
  const { resource, isBusy, handleChange, handleUpload, startEditing, editorDialog } = usePhotoAreaActions({});
  // Only feeds the "used in N packages" lines: a failure just hides them.
  const rules = useResource(loadPackageRules, []);
  const [query, setQuery] = useState('');
  const [requestedPage, setRequestedPage] = useState(1);
  const all = resource.data?.common ?? [];

  useEffect(() => setRequestedPage(1), [query]);

  const filtered = useMemo(() => filterPhotos(all, query), [all, query]);
  const { page, items } = pageSlice(filtered, requestedPage);
  const usage = useMemo(() => (rules.data ? usageOf({ photoIds: all.map((photo) => photo.id), packages: rules.data.packages }) : undefined), [all, rules.data]);
  const images = items.map((photo, index) => ({
    ...toGalleryImage({ photo, title: TITLE, position: (page - 1) * COMMON_PHOTOS_PER_PAGE + index + 1 }),
    ...(usage ? { caption: describeUsage(usage.countByPhoto.get(photo.id) ?? 0) } : {}),
  }));

  return (
    <>
      <PageHeader title={TITLE} subtitle="Fotos que valem para vários pacotes, como as paisagens ao redor. Cada pacote escolhe se usa todas ou só algumas." />
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data ? (
        <section className="card">
          <p className="hint">
            Para um pacote usar estas fotos, abra <Link to="/cardapio/regras">Regras dos pacotes</Link> &gt; Fotos do pacote.
            {usage ? ` Hoje ${usage.packagesUsing === 1 ? '1 pacote usa' : `${usage.packagesUsing} pacotes usam`} as fotos comuns.` : ''}
          </p>
          {all.length > COMMON_PHOTOS_PER_PAGE || query !== '' ? (
            <div className="field"><label htmlFor="common-photos-search">Buscar pelo texto da foto</label>
              <input id="common-photos-search" type="search" maxLength={80} autoComplete="off" placeholder="Ex.: piscina" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
          ) : null}
          {query !== '' && filtered.length === 0 ? <p className="hint" role="status">Nenhuma foto com esse texto.</p> : null}
          <ImageGalleryManager content={{ title: TITLE, hint: 'Aparecem no detalhe dos pacotes que usam as fotos comuns, nesta ordem.' }} isBusy={isBusy || resource.isLoading}
            images={images} totalCount={all.length} positionOffset={(page - 1) * COMMON_PHOTOS_PER_PAGE}
            limits={{ maximumImages: MAXIMUM_COMMON_PHOTOS, maximumBytes: PHOTO_BYTES_LIMIT, acceptedTypes: PHOTO_ACCEPTED_TYPES }}
            actions={{
              upload: (file) => handleUpload({ kind: 'common', file }),
              reorder: (ids) => handleChange(() => reorderPhotos({ kind: 'common', ids: mergeVisibleOrder({ fullIds: all.map((photo) => photo.id), visibleOrder: ids }) }), 'Ordem salva.'),
              remove: (ids) => handleChange(() => removePhotos({ kind: 'common', ids }), ids.length === 1 ? 'Foto removida.' : 'Fotos removidas.'),
              moveTo: { label: 'Mover para a Galeria', run: (ids) => handleChange(() => movePhotos({ kind: 'common', to: 'gallery', ids }), 'Fotos movidas.') },
              onEdit: (image) => { const photo = all.find((entry) => entry.id === image.id); if (photo) startEditing({ kind: 'common', photo }); },
            }} />
          <PaginationBar pagination={{ total: filtered.length, page, perPage: COMMON_PHOTOS_PER_PAGE }} onPageChange={setRequestedPage} />
        </section>
      ) : null}
      {editorDialog}
    </>
  );
}
