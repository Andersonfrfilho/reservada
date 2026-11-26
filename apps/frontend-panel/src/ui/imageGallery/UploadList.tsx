// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '../Icon';

import type { UploadRow } from './useGalleryUploads';

const STATUS_WORDS = { waiting: 'Na fila', sending: 'Enviando…', done: 'Enviada', error: 'Não enviada' } as const;

type UploadListProps = { readonly rows: readonly UploadRow[]; readonly isUploading: boolean; readonly onClose: () => void };

export function UploadList({ rows, isUploading, onClose }: UploadListProps): ReactNode {
  if (rows.length === 0) return null;
  const finished = rows.filter((row) => row.status === 'done' || row.status === 'error').length;
  return (
    <div className="gallery-uploads" role="region" aria-label="Envio de fotos">
      <div className="gallery-uploads-head">
        <strong role="status">{isUploading ? `Enviando ${finished} de ${rows.length}` : `Envio concluído: ${rows.filter((row) => row.status === 'done').length} de ${rows.length}`}</strong>
        {isUploading ? null : <button type="button" className="btn btn-secondary btn-small" onClick={onClose}><Icon name="close" />Fechar</button>}
      </div>
      <div className="gallery-progress" aria-hidden="true"><span className="gallery-progress-bar" data-progress={Math.round((finished / rows.length) * 10)} /></div>
      <ul className="gallery-upload-list">
        {rows.map((row) => (
          <li key={row.key} className={`gallery-upload is-${row.status}`}>
            <span className="gallery-upload-name">{row.name}</span>
            <span className="gallery-upload-state">{row.status === 'done' ? <Icon name="check" /> : row.status === 'error' ? <Icon name="close" /> : null}{STATUS_WORDS[row.status]}</span>
            {row.message === undefined ? null : <small className="gallery-upload-message">{row.message}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}
