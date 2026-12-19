// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import type { SitePhoto } from '@/api/photosApi';

import { filterPhotos } from '../../site/commonPhotos/commonPhotosModel';

import { toggleChoice } from './commonPhotoChoice';

type CommonPhotosPickerProps = {
  readonly photos: readonly SitePhoto[];
  readonly selected: readonly string[];
  readonly onChange: (ids: string[]) => void;
};

const SEARCH_FROM = 24;

// A scrollable grid of the common photos with a checkbox on each; the search appears when the library is long.
export function CommonPhotosPicker({ photos, selected, onChange }: CommonPhotosPickerProps): ReactNode {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => filterPhotos(photos, query), [photos, query]);
  const photoIds = photos.map((photo) => photo.id);
  const chosen = new Set(selected);
  const chosenCount = photoIds.filter((id) => chosen.has(id)).length;

  function handleToggle(ids: readonly string[], isOn: boolean): void {
    onChange(toggleChoice({ photoIds, selected, toggled: ids, isOn }));
  }

  return (
    <div className="common-picker">
      <div className="common-picker-head">
        <span role="status">{chosenCount} de {photos.length} {photos.length === 1 ? 'foto marcada' : 'fotos marcadas'}</span>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => handleToggle(visible.map((photo) => photo.id), true)}>Marcar {query === '' ? 'todas' : 'as encontradas'}</button>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => handleToggle(visible.map((photo) => photo.id), false)}>Desmarcar {query === '' ? 'todas' : 'as encontradas'}</button>
      </div>
      {photos.length > SEARCH_FROM ? (
        <div className="field"><label htmlFor="common-picker-search">Buscar pelo texto da foto</label>
          <input id="common-picker-search" type="search" maxLength={80} autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      ) : null}
      <ul className="common-picker-grid">
        {visible.map((photo, index) => (
          <li key={photo.id}>
            <label className={`common-picker-item${chosen.has(photo.id) ? ' is-selected' : ''}`}>
              <input type="checkbox" checked={chosen.has(photo.id)} onChange={(event) => handleToggle([photo.id], event.target.checked)} aria-label={`Usar ${photo.altText || `foto comum ${index + 1}`}`} />
              <img src={photo.url} alt="" loading="lazy" draggable={false} />
              <span className="common-picker-name">{photo.altText || `Foto ${index + 1}`}</span>
            </label>
          </li>
        ))}
      </ul>
      {query !== '' && visible.length === 0 ? <p className="hint" role="status">Nenhuma foto com esse texto.</p> : null}
    </div>
  );
}
