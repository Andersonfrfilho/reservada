// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getReplySuggestion, sendReservationReply } from '@/api/reservationsApi';
import type { ReplySuggestion } from '@/api/types';
import { useToast } from '@/ui/Toast';

export function ReplyPanel({ reservationId, onSent }: { reservationId: string; onSent: () => void }): ReactNode {
  const toast = useToast();
  const [suggestion, setSuggestion] = useState<ReplySuggestion | undefined>(undefined);
  const [text, setText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isWindowClosed, setIsWindowClosed] = useState(false);

  async function handleOpen(): Promise<void> {
    setIsBusy(true);
    try {
      const loaded = await getReplySuggestion(reservationId);
      setSuggestion(loaded);
      setText(loaded.text);
      setIsWindowClosed(!loaded.isWindowOpen);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSend(): Promise<void> {
    setIsBusy(true);
    try {
      await sendReservationReply(reservationId, text.trim());
      toast.success('Mensagem enviada pelo WhatsApp.');
      setSuggestion(undefined);
      onSent();
    } catch (caught) {
      if (caught instanceof Error && 'code' in caught && caught.code === 'WHATSAPP_WINDOW_CLOSED') setIsWindowClosed(true);
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  if (!suggestion) {
    return <button type="button" className="btn btn-secondary" aria-busy={isBusy} disabled={isBusy} onClick={() => void handleOpen()}>{isBusy ? 'Carregando…' : 'Responder pelo WhatsApp'}</button>;
  }

  return (
    <div className="reply-box">
      <label htmlFor="reply-text" className="field-label">Mensagem para o hóspede (você pode editar)</label>
      <textarea id="reply-text" value={text} onChange={(event) => setText(event.target.value)} />
      {isWindowClosed ? (
        <p className="notice" role="alert">A janela de 24 h do WhatsApp está fechada: o hóspede não escreve há mais de um dia, então o envio livre não é permitido pela Meta. Só será possível responder quando ele mandar uma nova mensagem.</p>
      ) : null}
      <div className="action-row">
        <button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy || isWindowClosed || !text.trim()} onClick={() => void handleSend()}>{isBusy ? 'Enviando…' : 'Enviar pelo WhatsApp'}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setSuggestion(undefined)}>Fechar</button>
      </div>
    </div>
  );
}
