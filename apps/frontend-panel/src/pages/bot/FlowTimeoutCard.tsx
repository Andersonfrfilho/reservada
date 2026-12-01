// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getFlowTimeout, saveFlowTimeout, type FlowTimeout } from '@/api/flowTimeoutApi';
import { useResource } from '@/hooks/useResource';
import { Field, Toggle } from '@/ui/Field';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const TIMEOUT_OPTIONS: readonly SelectOption[] = [
  { id: '15', label: '15 minutos' }, { id: '30', label: '30 minutos' }, { id: '60', label: '1 hora (padrão)' },
  { id: '120', label: '2 horas' }, { id: '240', label: '4 horas' }, { id: '720', label: '12 horas' },
  { id: '1440', label: '24 horas' }, { id: '0', label: 'Nunca (continua de onde parou)' },
];

type FlowTimeoutFormProps = { readonly timeout: FlowTimeout; readonly onSaved: (timeout: FlowTimeout) => void };

function optionsWith(minutes: number): readonly SelectOption[] {
  return TIMEOUT_OPTIONS.some((option) => option.id === String(minutes)) ? TIMEOUT_OPTIONS : [...TIMEOUT_OPTIONS, { id: String(minutes), label: `${minutes} minutos` }];
}

function FlowTimeoutForm({ timeout, onSaved }: FlowTimeoutFormProps): ReactNode {
  const toast = useToast();
  const [minutes, setMinutes] = useState(String(timeout.minutes));
  const [sendsClosingMessage, setSendsClosingMessage] = useState(timeout.sendsClosingMessage);
  const isUnchanged = minutes === String(timeout.minutes) && sendsClosingMessage === timeout.sendsClosingMessage;
  const [isSaving, setIsSaving] = useState(false);

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      onSaved(await saveFlowTimeout({ minutes: Number(minutes), sendsClosingMessage }));
      toast.success('Tempo da conversa salvo.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="flow-timeout-title">
      <h2 id="flow-timeout-title">Conversa parada</h2>
      <p className="hint">Quando o cliente para de responder no meio de um fluxo e volta depois desse tempo, o robô recomeça do início, em vez de continuar a pergunta antiga. Conversas com a equipe não são afetadas.</p>
      <div className="form-grid">
        <Field label="Recomeçar do início depois de">
          {(props) => <SelectMenu id={props.id} label="Recomeçar do início depois de" value={minutes} options={optionsWith(Number(minutes))} onChange={setMinutes} />}
        </Field>
      </div>
      <Toggle label="Avisar o cliente que a conversa foi encerrada" isChecked={sendsClosingMessage} isDisabled={isSaving || minutes === '0'} onChange={setSendsClosingMessage} />
      <p className="hint">O aviso só sai dentro das 24 horas desde a última mensagem do cliente, como mensagem comum (sem custo na Meta). Fora disso nada é enviado: a conversa só volta ao início. O texto fica em Robô &gt; Textos, "Encerramento por conversa parada".</p>
      <button type="button" className="btn btn-primary" disabled={isSaving || isUnchanged} aria-busy={isSaving} onClick={() => void handleSave()}>Salvar</button>
    </section>
  );
}

export function FlowTimeoutCard(): ReactNode {
  const resource = useResource(getFlowTimeout, []);
  if (resource.isLoading && !resource.data) return <LoadingState />;
  if (resource.error && !resource.data) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!resource.data) return null;
  return <FlowTimeoutForm key={`${resource.data.minutes}:${resource.data.sendsClosingMessage}`} timeout={resource.data} onSaved={resource.setData} />;
}
