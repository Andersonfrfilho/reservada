// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { centsToMoney, expensesApi, moneyToCents, type ExpenseOccurrence } from '@/api/expensesApi';
import { formatIsoDate, todayIsoDate } from '@/lib/format';
import { MoneyInput } from '@/pages/catalog/packageRules/MoneyInput';
import { Field } from '@/ui/Field';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

type Props = { readonly occurrence: ExpenseOccurrence; readonly onClose: () => void; readonly onSaved: () => void };

// "Pagar": the amount paid (fine, discount) and the day; the default is the expected amount, today.
export function SettleDialog({ occurrence, onClose, onSaved }: Props): ReactNode {
  const toast = useToast();
  const [paidCents, setPaidCents] = useState(moneyToCents(occurrence.expectedAmount));
  const [paidAt, setPaidAt] = useState(todayIsoDate());
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      await expensesApi.settle(occurrence.id, { paidAmount: centsToMoney(paidCents), paidAt, ...(note.trim() ? { settlementNote: note.trim() } : {}) });
      toast.success('Pagamento registrado.');
      onSaved();
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={`Pagar: ${occurrence.expenseName}`} onClose={onClose}>
      <p className="muted">Vencimento {formatIsoDate(occurrence.dueDate)}.</p>
      <div className="form-grid">
        <Field label="Valor pago" hint="Com juros ou desconto, se houve.">{(props) => <MoneyInput id={props.id} cents={paidCents} describedBy={props['aria-describedby']} onChange={setPaidCents} />}</Field>
        <Field label="Pago em">{(props) => <input {...props} type="date" value={paidAt} max={todayIsoDate()} onChange={(event) => setPaidAt(event.target.value)} />}</Field>
        <div className="is-wide"><Field label="Observação" hint="Opcional (ex.: pago no Pix da conta da empresa).">{(props) => <input {...props} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />}</Field></div>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || paidCents <= 0 || paidAt === ''} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Registrar pagamento'}</button>
      </div>
    </Modal>
  );
}
