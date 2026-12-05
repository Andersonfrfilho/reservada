// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { expensesApi, type ExpenseOccurrence } from '@/api/expensesApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, formatIsoDate } from '@/lib/format';
import { useConfirm } from '@/ui/ConfirmProvider';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

export const ATTACHMENT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,application/xml,text/xml,.xml';
const KILOBYTE = 1024;

function sizeLabel(bytes: number): string {
  return bytes < KILOBYTE * KILOBYTE ? `${Math.max(1, Math.round(bytes / KILOBYTE))} KB` : `${(bytes / KILOBYTE / KILOBYTE).toFixed(1)} MB`;
}

type Props = { readonly occurrence: ExpenseOccurrence; readonly onClose: () => void };

// Bill, receipt or NF-e of an account: kept in the private bucket, opened by a 5-minute link in a new tab.
export function AttachmentsDialog({ occurrence, onClose }: Props): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [reloadKey, setReloadKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const list = useResource(() => expensesApi.attachments(occurrence.expenseId), [occurrence.expenseId, reloadKey]);

  async function handlePick(file: File): Promise<void> {
    setIsUploading(true);
    try {
      await expensesApi.attach(occurrence.expenseId, file, occurrence.id);
      toast.success('Anexo guardado.');
      setReloadKey((key) => key + 1);
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    } finally {
      setIsUploading(false);
    }
  }

  async function handleOpen(attachmentId: string): Promise<void> {
    try {
      window.open((await expensesApi.attachmentLink(attachmentId)).url, '_blank', 'noopener');
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    }
  }

  async function handleRemove(attachmentId: string, fileName: string): Promise<void> {
    if (!(await confirm({ title: 'Remover o anexo?', message: `"${fileName}" será apagado.`, confirmLabel: 'Remover', isDestructive: true }))) return;
    try {
      await expensesApi.removeAttachment(attachmentId);
      setReloadKey((key) => key + 1);
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    }
  }

  const rows = list.data ?? [];
  return (
    <Modal title={`Anexos: ${occurrence.expenseName}`} onClose={onClose}>
      {list.isLoading && !list.data ? <LoadingState label="Carregando anexos…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum anexo" hint="Guarde aqui o boleto, o recibo ou a nota da conta." /> : null}
      {rows.length > 0 ? (
        <ul className="expense-attachments">
          {rows.map((attachment) => (
            <li key={attachment.id}>
              <span>
                <strong>{attachment.fileName}</strong>
                <small className="muted">{sizeLabel(attachment.bytes)} · {formatDateTime(attachment.createdAt)}{attachment.occurrenceId === occurrence.id ? ` · deste vencimento (${formatIsoDate(occurrence.dueDate)})` : ''}</small>
              </span>
              <span className="action-row">
                <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleOpen(attachment.id)}><Icon name="download" />Abrir</button>
                <button type="button" className="btn btn-secondary btn-small" aria-label={`Remover ${attachment.fileName}`} onClick={() => void handleRemove(attachment.id, attachment.fileName)}><Icon name="trash" /></button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="form-actions">
        <FilePicker label={isUploading ? 'Enviando…' : 'Anexar arquivo'} accept={ATTACHMENT_ACCEPT} isDisabled={isUploading} onPick={(file) => void handlePick(file)} />
        <small className="muted">PDF, foto ou XML, até 10 MB.</small>
      </div>
    </Modal>
  );
}
