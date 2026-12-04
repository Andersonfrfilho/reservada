// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useState, type FormEvent, type ReactNode } from 'react';

import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { EvolutionProfileDialog } from './EvolutionProfileDialog';
import { EvolutionQrDialog } from './EvolutionQrDialog';
import { evolutionLinesApi, type EvolutionLine, type EvolutionLineState } from './evolutionLinesApi';

const STATE_VIEW: Readonly<Record<EvolutionLineState, { readonly label: string; readonly tone: string }>> = {
  open: { label: 'Conectada', tone: 'green' },
  connecting: { label: 'Aguardando leitura', tone: 'amber' },
  close: { label: 'Desconectada', tone: 'red' },
  unknown: { label: 'Sem resposta do servidor', tone: 'gray' },
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

// Post-sale lines (WhatsApp outside Meta): the team names a line, reads the QR code with the company's phone and sees whether it is on.
export function EvolutionLinesSection(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const lines = useResource(() => evolutionLinesApi.list(), []);
  const [label, setLabel] = useState('Pós-venda');
  const [isCreating, setIsCreating] = useState(false);
  const [scanning, setScanning] = useState<EvolutionLine | undefined>(undefined);
  const [editing, setEditing] = useState<EvolutionLine | undefined>(undefined);
  const { reload } = lines;

  const handleConnected = useCallback(() => {
    setScanning(undefined);
    toast.success('Linha conectada.');
    reload();
  }, [reload, toast]);

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setIsCreating(true);
    try {
      const created = await evolutionLinesApi.create(label);
      toast.success('Linha criada. Agora leia o QR code com o celular da linha.');
      reload();
      setScanning(created);
    } catch (error: unknown) {
      toast.error(messageOf(error, 'Não foi possível criar a linha.'));
    } finally {
      setIsCreating(false);
    }
  }

  async function handleDisconnect(line: EvolutionLine): Promise<void> {
    const isConfirmed = await confirm({ title: 'Desconectar a linha?', message: `O celular deixa de enviar as mensagens de pós-venda de "${line.label}" até ser conectado de novo.`, confirmLabel: 'Desconectar', isDestructive: true });
    if (!isConfirmed) return;
    try {
      await evolutionLinesApi.disconnect(line.id);
      toast.success('Linha desconectada.');
      reload();
    } catch (error: unknown) {
      toast.error(messageOf(error, 'Não foi possível desconectar a linha.'));
    }
  }

  const data = lines.data;
  return (
    <section className="card connection-state" aria-label="Linhas de pós-venda">
      <div className="connection-head"><Icon name="plug" /><h3>Linhas de pós-venda</h3><Chip tone="gray">WhatsApp do celular</Chip></div>
      <p>Lembretes, boas-vindas e pesquisa depois da estadia saem por um número de WhatsApp comum, conectado aqui pelo QR code. Use um chip só para isso: este tipo de conexão não é oficial da Meta.</p>
      {lines.isLoading && !data ? <LoadingState label="Carregando linhas…" /> : null}
      {lines.error && !data ? <ErrorState message={lines.error} onRetry={reload} /> : null}
      {data && !data.isConfigured ? <p className="muted">O servidor do WhatsApp de pós-venda ainda não está ligado neste ambiente.</p> : null}
      {data?.isConfigured ? (
        <>
          {data.lines.length > 0 ? (
            <ul className="connection-checks">
              {data.lines.map((line) => {
                const view = STATE_VIEW[line.state];
                return (
                  <li key={line.id} className="connection-check evolution-line">
                    <span><strong>{line.label}</strong>{line.numberLastDigits ? ` · final ${line.numberLastDigits}` : ''}{line.connectedAt ? <small className="muted"> · desde {formatDateTime(line.connectedAt)}</small> : null}</span>
                    <Chip tone={view.tone}>{view.label}</Chip>
                    {line.state === 'open'
                      ? <><button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(line)}><Icon name="edit" />Nome e foto</button><button type="button" className="btn btn-secondary btn-small" onClick={() => void handleDisconnect(line)}>Desconectar</button></>
                      : <button type="button" className="btn btn-primary btn-small" onClick={() => setScanning(line)}><Icon name="link" />Conectar</button>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="muted">Nenhuma linha ainda.</p>}
          <form className="evolution-new" onSubmit={(event) => void handleCreate(event)}>
            <Field label="Nome da nova linha" hint="Só para a equipe reconhecer (ex.: Pós-venda).">
              {(controlProps) => <input {...controlProps} value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} />}
            </Field>
            <button type="submit" className="btn btn-primary" disabled={isCreating || label.trim().length < 2}>{isCreating ? 'Criando…' : 'Criar linha e mostrar o QR code'}</button>
          </form>
        </>
      ) : null}
      {editing ? <EvolutionProfileDialog line={editing} onClose={() => setEditing(undefined)} /> : null}
      {scanning ? <EvolutionQrDialog lineId={scanning.id} label={scanning.label} onConnected={handleConnected} onClose={() => { setScanning(undefined); reload(); }} /> : null}
    </section>
  );
}
