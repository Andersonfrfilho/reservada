// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, type ReactNode } from 'react';

import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useScrollLock } from '../hooks/useScrollLock';
import type { OfferPhoto } from '../offer.types';
import { Icon } from './Icon';

type LightboxProps = {
  readonly photos: readonly OfferPhoto[];
  readonly index: number;
  readonly onIndexChange: (index: number) => void;
  readonly onClose: () => void;
};

// docs/preview/assets/gallery.js lightbox: close, previous/next, caption "label · alt", arrow keys.
export function Lightbox({ photos, index, onIndexChange, onClose }: LightboxProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const photo = photos[index];
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(rootRef, handleEscape);
  useScrollLock(true);
  const step = useCallback((delta: number) => onIndexChange((index + delta + photos.length) % photos.length), [index, onIndexChange, photos.length]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [step]);

  if (photo === undefined) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Galeria de fotos" ref={rootRef} tabIndex={-1}>
      <button type="button" className="lightbox-close icon-button" aria-label="Fechar galeria" data-autofocus="" onClick={onClose}><Icon name="x" /></button>
      <button type="button" className="lightbox-nav is-prev icon-button" aria-label="Foto anterior" onClick={() => step(-1)}><Icon name="chevron-left" /></button>
      <figure>
        <img key={photo.src} className="is-swapping" src={photo.src} alt={photo.alt} />
        <figcaption>{`${photo.label} · ${photo.alt}`} ({index + 1}/{photos.length})</figcaption>
      </figure>
      <button type="button" className="lightbox-nav is-next icon-button" aria-label="Próxima foto" onClick={() => step(1)}><Icon name="chevron-right" /></button>
    </div>
  );
}
