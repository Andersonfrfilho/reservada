// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { cancelInvoice, type StaffInvoice } from '@/api/invoicesApi';
import { formatCents } from '@/lib/format';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { CANCEL_REASON_MAXIMUM_LENGTH, CANCEL_REASON_MINIMUM_LENGTH, canConfirmCancel, isCancelReasonValid } from './invoiceSummary';

// Two steps so a note is never cancelled by one stray click: the reason first, then a plain confirmation that repeats what will happen.
export function CancelInvoiceDialog({ invoice, onClose, onCancelled }: { readonly invoice: StaffInvoice; readonly onClose: () => void; readonly onCancelled: () => void }): ReactNode {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const isValid = isCancelReasonValid(reason);
  const remaining = CANCEL_REASON_MINIMUM_LENGTH - reason.trim().length;
  const keepRef = useRef<HTMLButtonElement>(null);
  const shownAtRef = useRef(0);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  // The confirmation opens on the safe button: Enter from "Continuar" can never run on into the cancellation.
  useEffect(() => {
    if (!isConfirming) return;
    shownAtRef.current = Date.now();
    keepRef.current?.focus();
  }, [isConfirming]);
  // The dialog's own focus lands on "Fechar"; the reason step starts where the typing is.
  useEffect(() => {
    if (!isConfirming) reasonRef.current?.focus();
  }, [isConfirming]);

  function handleConfirmKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.repeat) event.preventDefault();
  }

  function handleConfirmClick(): void {
    if (!canConfirmCancel({ shownAt: shownAtRef.current, now: Date.now(), isRepeat: false })) return;
    void handleCancel();
  }

  async function handleCancel(): Promise<void> {
    setIsBusy(true);
    setError(undefined);
    try {
      await cancelInvoice({ invoiceId: invoice.id, reason: reason.trim() });
      toast.success('Nota cancelada.');
      onCancelled();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
      setIsConfirming(false);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Modal title="Cancelar nota fiscal" onClose={onClose}>
      {isConfirming ? (
        <div key="confirm" className="invoice-cancel-confirm">
          <p className="confirm-message">A nota {invoice.number ?? ''} de {formatCents(invoice.amountCents)} será cancelada no Sistema Nacional. Isso não pode ser desfeito.</p>
          <p className="muted invoice-cancel-reason">Motivo: {reason.trim()}</p>
          <div className="form-actions">
            <button ref={keepRef} type="button" className="btn btn-secondary" disabled={isBusy} onClick={() => setIsConfirming(false)}>Voltar e manter a nota</button>
            <button type="button" className="btn btn-danger" aria-busy={isBusy} disabled={isBusy} onKeyDown={handleConfirmKeyDown} onClick={handleConfirmClick}>{isBusy ? 'Cancelando…' : 'Cancelar a nota'}</button>
          </div>
        </div>
      ) : (
        <div key="reason" className="invoice-cancel-reason-step">
          {error ? <p className="field-error" role="alert">{error}</p> : null}
          <Field label="Motivo do cancelamento" hint={isValid || reason === '' ? `Mínimo de ${CANCEL_REASON_MINIMUM_LENGTH} caracteres. Fica no histórico da nota.` : `Faltam ${remaining} caracteres.`}>
            {(props) => <textarea {...props} ref={reasonRef} rows={3} maxLength={CANCEL_REASON_MAXIMUM_LENGTH} value={reason} onChange={(event) => setReason(event.target.value)} />}
          </Field>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Voltar</button>
            <button type="button" className="btn btn-danger" disabled={!isValid} onClick={() => setIsConfirming(true)}>Continuar</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
