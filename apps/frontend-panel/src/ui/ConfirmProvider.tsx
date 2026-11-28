// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { Modal } from './Modal';

type ConfirmOptions = { title: string; message: string; confirmLabel?: string; isDestructive?: boolean };
type ConfirmFunction = (options: ConfirmOptions) => Promise<boolean>;
type PendingConfirm = ConfirmOptions & { resolve: (isConfirmed: boolean) => void };

const ConfirmContext = createContext<ConfirmFunction | undefined>(undefined);

export function ConfirmProvider({ children }: { children: ReactNode }): ReactNode {
  const [pending, setPending] = useState<PendingConfirm | undefined>(undefined);

  const confirm = useCallback<ConfirmFunction>(
    (options) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );
  const value = useMemo(() => confirm, [confirm]);

  function handleAnswer(isConfirmed: boolean): void {
    pending?.resolve(isConfirmed);
    setPending(undefined);
  }

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending ? (
        <Modal title={pending.title} onClose={() => handleAnswer(false)}>
          <p className="confirm-message">{pending.message}</p>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => handleAnswer(false)}>Voltar</button>
            <button type="button" className={pending.isDestructive === false ? 'btn btn-primary' : 'btn btn-danger'} onClick={() => handleAnswer(true)}>
              {pending.confirmLabel ?? 'Confirmar'}
            </button>
          </div>
        </Modal>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFunction {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}
