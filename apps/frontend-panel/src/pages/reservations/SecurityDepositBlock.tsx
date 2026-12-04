// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getSecurityDeposit, retainSecurityDeposit, type SecurityDepositChannel, type SecurityDepositView } from '@/api/securityDepositApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime } from '@/lib/format';
import { Chip, type ChipTone } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Icon, type IconName } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

type SecurityDepositBlockProps = { readonly reservationId: string; readonly reloadKey: number; readonly onChanged: () => void };

const CHANNEL_LABEL: Readonly<Record<SecurityDepositChannel, string>> = { site: 'no site, ao reservar', whatsapp: 'pelo WhatsApp', guest_area: 'na área do hóspede' };
const RETENTION_REASON_MINIMUM = 10;

type DepositState = { readonly label: string; readonly tone: ChipTone; readonly icon: IconName };

// What the deposit is doing now, in the team's words: waiting for the term, waiting for the money, paid, returned or kept.
function stateOf(view: SecurityDepositView): DepositState {
  if (!view.acceptance) return { label: 'Termo não aceito', tone: 'amber', icon: 'alert' };
  const charge = view.charge;
  if (!charge || charge.status === 'pending' || charge.status === 'authorized') return { label: 'Caução a pagar', tone: 'amber', icon: 'clock' };
  if (charge.status === 'approved' && charge.refundedCents === 0) return { label: 'Caução paga', tone: 'green', icon: 'check' };
  if (charge.refundedCents >= charge.amountCents) return { label: 'Caução devolvida', tone: 'gray', icon: 'check' };
  if (charge.refundedCents > 0) return { label: 'Caução devolvida em parte', tone: 'teal', icon: 'check' };
  return { label: 'Caução não paga', tone: 'red', icon: 'close' };
}

// The deposit of a reservation booked inside the cancellation deadline: its state, the proof of the term (when, where, from which address) with the exact text,
// and "Reter caução" for the owner. Returning it goes through the refund of the charge below (two people).
export function SecurityDepositBlock({ reservationId, reloadKey, onChanged }: SecurityDepositBlockProps): ReactNode {
  const deposit = useResource(() => getSecurityDeposit(reservationId), [reservationId, reloadKey]);
  const [isRetaining, setIsRetaining] = useState(false);
  const view = deposit.data;
  if (!view?.isRequired) return null;
  const state = stateOf(view);
  const charge = view.charge;
  const canRetain = charge?.status === 'approved' && charge.refundedCents < charge.amountCents;

  return (
    <div className="security-deposit" aria-label="Caução">
      <p className="payment-state">
        <strong>Caução {formatCents(view.amountCents)}</strong>
        <Chip tone={state.tone}><Icon name={state.icon} />{state.label}</Chip>
      </p>
      {view.acceptance ? (
        <>
          <p className="security-deposit-proof">
            <Icon name="check" />
            <span>Termo aceito em {formatDateTime(view.acceptance.acceptedAt)} {CHANNEL_LABEL[view.acceptance.channel]}{view.acceptance.ip ? ` · IP ${view.acceptance.ip}` : ''} · versão {view.acceptance.termVersion}</span>
          </p>
          <a className="btn btn-secondary" href={view.acceptance.termUrl} target="_blank" rel="noreferrer"><Icon name="file" />Ver o termo aceito</a>
        </>
      ) : <p className="muted">O hóspede ainda não aceitou o termo: ele aceita na área do hóspede, e a cobrança da caução sai depois do aceite.</p>}
      {canRetain ? <button type="button" className="btn btn-secondary" onClick={() => setIsRetaining(true)}><Icon name="alert" />Reter caução</button> : null}
      {isRetaining && charge ? <RetentionDialog chargeId={charge.id} amountCents={charge.amountCents - charge.refundedCents} onClose={() => setIsRetaining(false)} onDone={() => { setIsRetaining(false); deposit.reload(); onChanged(); }} /> : null}
    </div>
  );
}

function RetentionDialog({ chargeId, amountCents, onClose, onDone }: { readonly chargeId: string; readonly amountCents: number; readonly onClose: () => void; readonly onDone: () => void }): ReactNode {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  async function handleConfirm(): Promise<void> {
    if (reason.trim().length < RETENTION_REASON_MINIMUM) { setError('Explique o motivo em pelo menos 10 caracteres.'); return; }
    setIsSaving(true);
    try {
      await retainSecurityDeposit({ chargeId, reason: reason.trim() });
      toast.success('Retenção registrada no histórico da reserva.');
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title="Reter caução" onClose={onClose}>
      <p>Fica com a empresa {formatCents(amountCents)} da caução. Para devolver só uma parte, use o estorno da cobrança com o valor a devolver.</p>
      <Field label="Motivo (o hóspede pode pedir para ver)" error={error}>
        {(props) => <textarea {...props} rows={4} maxLength={500} value={reason} onChange={(event) => { setReason(event.target.value); setError(undefined); }} />}
      </Field>
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-danger" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleConfirm()}><Icon name="check" />{isSaving ? 'Registrando…' : 'Reter caução'}</button>
      </div>
    </Modal>
  );
}
