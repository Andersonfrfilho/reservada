// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';

import { Icon } from './Icon';

type ModalProps = { title: string; onClose: () => void; children: ReactNode; isWide?: boolean };

export function Modal({ title, onClose, children, isWide = false }: ModalProps): ReactNode {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === dialogRef.current) onClose();
  }

  return (
    <dialog ref={dialogRef} className={isWide ? 'modal is-wide' : 'modal'} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={handleBackdropClick} aria-label={title}>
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
