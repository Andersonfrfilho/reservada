// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

import { Icon } from './Icon';

type ModalProps = { title: string; onClose: () => void; children: ReactNode; isWide?: boolean };

const EXIT_MS = 200;

// Exit animation: `is-closing` fades the dialog and its backdrop, then the real onClose unmounts it (at once with reduced motion).
export function Modal({ title, onClose: onCloseNow, children, isWide = false }: ModalProps): ReactNode {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isClosing, setIsClosing] = useState(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onCloseNow);
  useEffect(() => { onCloseRef.current = onCloseNow; }, [onCloseNow]);
  const onClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onCloseRef.current(); return; }
    setIsClosing(true);
    window.setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === dialogRef.current) onClose();
  }

  return (
    <dialog ref={dialogRef} className={`${isWide ? 'modal is-wide' : 'modal'}${isClosing ? ' is-closing' : ''}`} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={handleBackdropClick} aria-label={title}>
      <div className="modal-card">
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" /></button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
