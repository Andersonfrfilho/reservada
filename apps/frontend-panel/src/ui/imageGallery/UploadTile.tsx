// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type DragEvent, type ReactNode } from 'react';

import { Icon } from '../Icon';

type UploadTileProps = {
  readonly title: string;
  readonly accept: string;
  readonly remaining: number;
  readonly isDisabled: boolean;
  readonly onFiles: (files: readonly File[]) => void;
};

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).includes('Files');
}

// Last cell of the grid, same size as a thumbnail; the whole tile is the drop zone and the (hidden) multi-file input's button.
export function UploadTile({ title, accept, remaining, isDisabled, onFiles }: UploadTileProps): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);
  const isFull = remaining <= 0;

  function handleDragOver(event: DragEvent<HTMLElement>): void {
    if (isDisabled || !hasFiles(event)) return;
    event.preventDefault();
    setIsOver(true);
  }

  function handleDrop(event: DragEvent<HTMLElement>): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setIsOver(false);
    if (!isDisabled) onFiles(Array.from(event.dataTransfer.files));
  }

  return (
    <li className="gallery-tile-cell">
      <button type="button" className={isOver ? 'gallery-tile is-over' : 'gallery-tile'} disabled={isDisabled || isFull}
        aria-label={isFull ? `${title}: limite de fotos atingido` : `Enviar fotos: ${title}`}
        onClick={() => inputRef.current?.click()} onDragOver={handleDragOver} onDragLeave={() => setIsOver(false)} onDrop={handleDrop}>
        <Icon name="plus" />
        <strong>{isFull ? 'Limite atingido' : 'Enviar fotos'}</strong>
        <span>{isFull ? 'Remova uma foto para enviar outra' : 'ou arraste aqui'}</span>
      </button>
      <input ref={inputRef} type="file" accept={accept} multiple hidden tabIndex={-1} aria-label={`Escolher fotos: ${title}`}
        onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; onFiles(files); }} />
    </li>
  );
}
