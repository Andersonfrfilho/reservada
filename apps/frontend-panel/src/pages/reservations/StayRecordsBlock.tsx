// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getStayRecords, recordStay, type StayRecord, type StayRecordKind } from '@/api/stayRecordsApi';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';

import '@/styles/payments.css';

type StayRecordsBlockProps = { readonly reservationId: string; readonly onChanged: () => void };

const KIND_LABEL: Readonly<Record<StayRecordKind, string>> = { check_in: 'Entrada', check_out: 'Saída' };
const NOTE_MAXIMUM = 300;

// Proof that the stay was used: the team records the arrival (photo ID checked) and the departure. It goes to the history and to the card dispute dossier.
export function StayRecordsBlock({ reservationId, onChanged }: StayRecordsBlockProps): ReactNode {
  const records = useResource(() => getStayRecords(reservationId), [reservationId]);
  const { staff } = useAuth();
  const [recording, setRecording] = useState<StayRecordKind | undefined>(undefined);
  const list = records.data ?? [];
  const hasCheckIn = list.some((record) => record.kind === 'check_in');
  const hasCheckOut = list.some((record) => record.kind === 'check_out');
  const next: StayRecordKind | undefined = !hasCheckIn ? 'check_in' : !hasCheckOut ? 'check_out' : undefined;

  function describe(record: StayRecord): string {
    const who = record.recordedBy === staff?.id ? 'por você' : 'pela equipe';
    const document = record.kind === 'check_in' ? (record.isDocumentChecked ? ' · documento com foto conferido' : '') : '';
    return `${formatDateTime(record.recordedAt)}, ${who}${document}${record.note ? ` · ${record.note}` : ''}`;
  }

  return (
    <section className="detail-section stay-records" aria-labelledby={`stay-records-${reservationId}`}>
      <h3 id={`stay-records-${reservationId}`}>Entrada e saída</h3>
      {list.length === 0 ? <p className="muted">Nada registrado ainda. Registrar a entrada e a saída prova que a hospedagem foi usada, se o pagamento for contestado.</p> : (
        <ul className="stay-record-list">
          {list.map((record) => (
            <li key={record.kind}><Chip tone="green"><Icon name="check" />{KIND_LABEL[record.kind]}</Chip><span>{describe(record)}</span></li>
          ))}
        </ul>
      )}
      {next ? <button type="button" className="btn btn-primary" onClick={() => setRecording(next)}><Icon name="check" />{next === 'check_in' ? 'Registrar entrada' : 'Registrar saída'}</button> : null}
      {recording ? <RecordDialog reservationId={reservationId} kind={recording} onClose={() => setRecording(undefined)} onDone={() => { setRecording(undefined); records.reload(); onChanged(); }} /> : null}
    </section>
  );
}

function RecordDialog({ reservationId, kind, onClose, onDone }: { readonly reservationId: string; readonly kind: StayRecordKind; readonly onClose: () => void; readonly onDone: () => void }): ReactNode {
  const toast = useToast();
  const [isDocumentChecked, setIsDocumentChecked] = useState(false);
  const [note, setNote] = useState('');
  const [documentError, setDocumentError] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isCheckIn = kind === 'check_in';

  async function handleConfirm(): Promise<void> {
    if (isCheckIn && !isDocumentChecked) { setDocumentError('Confira o documento oficial com foto do hóspede antes de registrar a entrada.'); return; }
    setIsSaving(true);
    try {
      await recordStay({ reservationId, kind, isDocumentChecked, note: note.trim() });
      toast.success(isCheckIn ? 'Entrada registrada.' : 'Saída registrada.');
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal title={isCheckIn ? 'Registrar entrada' : 'Registrar saída'} onClose={onClose}>
      <p>{isCheckIn ? 'O horário de agora fica registrado com o seu usuário.' : 'O horário de agora fica registrado com o seu usuário. A caução, se houver, é devolvida depois pelo estorno.'}</p>
      {isCheckIn ? <Toggle label="Conferi o documento oficial com foto do hóspede" isChecked={isDocumentChecked} onChange={(checked) => { setIsDocumentChecked(checked); setDocumentError(undefined); }} /> : null}
      {documentError ? <small role="alert" className="field-error">{documentError}</small> : null}
      <Field label="Observação (opcional)" hint="Ex.: chegou com 3 pessoas, placa do carro.">
        {(props) => <textarea {...props} rows={3} maxLength={NOTE_MAXIMUM} value={note} onChange={(event) => setNote(event.target.value)} />}
      </Field>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <div className="action-row">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleConfirm()}><Icon name="check" />{isSaving ? 'Registrando…' : isCheckIn ? 'Registrar entrada' : 'Registrar saída'}</button>
      </div>
    </Modal>
  );
}
