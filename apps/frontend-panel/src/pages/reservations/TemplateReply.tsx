// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getReplyTemplates, sendReplyTemplate } from '@/api/reservationsApi';
import { useResource } from '@/hooks/useResource';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { SelectMenu } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

type TemplateReplyProps = { readonly reservationId: string; readonly onSent: () => void };

// Window closed: only a template approved by Meta can reach the guest. Always a manual send, and Meta charges it.
export function TemplateReply({ reservationId, onSent }: TemplateReplyProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const resource = useResource(() => getReplyTemplates(reservationId), [reservationId]);
  const [chosenName, setChosenName] = useState<string | undefined>(undefined);
  const [isSending, setIsSending] = useState(false);
  const options = resource.data ?? [];
  const chosen = options.find((option) => option.name === chosenName) ?? options[0];

  async function handleSend(): Promise<void> {
    if (!chosen) return;
    const isConfirmed = await confirm({
      title: 'Enviar modelo pelo WhatsApp?', confirmLabel: 'Enviar modelo',
      message: `"${chosen.label}" vai para o hóspede como mensagem de modelo. A Meta cobra cada envio fora da janela de 24 h.`,
    });
    if (!isConfirmed) return;
    setIsSending(true);
    try {
      await sendReplyTemplate(reservationId, chosen.name);
      toast.success('Modelo enviado pelo WhatsApp.');
      onSent();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSending(false);
    }
  }

  if (resource.isLoading && !resource.data) return <LoadingState />;
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!chosen) return <p className="hint">Nenhum modelo aprovado serve para esta reserva.</p>;
  return (
    <div className="template-reply">
      <Field label="Enviar por um modelo aprovado">
        {(props) => (
          <SelectMenu id={props.id} label="Enviar por um modelo aprovado" value={chosen.name}
            options={options.map((option) => ({ id: option.name, label: option.label }))} onChange={setChosenName} />
        )}
      </Field>
      <p className="template-reply-preview">{chosen.preview}</p>
      <p className="hint">Mensagem de modelo: a Meta cobra cada envio. O hóspede pode responder, e aí a conversa volta a ser gratuita por 24 h.</p>
      <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void handleSend()}>{isSending ? 'Enviando…' : 'Enviar modelo pelo WhatsApp'}</button>
    </div>
  );
}
