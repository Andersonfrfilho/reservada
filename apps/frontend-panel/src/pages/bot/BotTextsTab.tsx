// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listBotTexts, restoreBotText, saveBotText } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { BotText } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { useConfirm } from '@/ui/ConfirmProvider';
import { MessageBubble } from '@/ui/MessageBubble';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const SAMPLE_VALUES: Record<string, string> = { nome: 'Maria', name: 'Maria', horario: 'seg a sáb, 8h às 18h' };

function fillPlaceholders(body: string): string {
  return body.replace(/\{(\w+)\}/g, (_match, key: string) => SAMPLE_VALUES[key] ?? `[${key}]`);
}

function BotTextCard({ text, onChanged }: { text: BotText; onChanged: (next: BotText) => void }): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState(text.body);
  const [isBusy, setIsBusy] = useState(false);
  const isDirty = draft !== text.body;

  async function run(action: () => Promise<BotText>, successText: string): Promise<void> {
    setIsBusy(true);
    try {
      const next = await action();
      onChanged(next);
      setDraft(next.body);
      toast.success(successText);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRestore(): Promise<void> {
    const isConfirmed = await confirm({ title: `Restaurar “${text.label}”?`, message: 'O texto volta ao padrão e a sua versão é perdida.', confirmLabel: 'Restaurar', isDestructive: true });
    if (isConfirmed) await run(() => restoreBotText(text.key), 'Texto restaurado.');
  }

  return (
    <article className="card bot-text-card">
      <div>
        <h3>{text.label}</h3>
        <p className="muted">{text.description}</p>
        <div className="field">
          <label htmlFor={`text-${text.key}`}>Texto</label>
          <textarea id={`text-${text.key}`} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <small>Use *negrito* e _itálico_ como no WhatsApp.</small>
        </div>
        {text.placeholders.length > 0 ? <p className="placeholder-hint">Você pode usar: {text.placeholders.map((placeholder) => <code key={placeholder}>{placeholder}</code>)}</p> : null}
        <div className="form-actions">
          {text.isCustomized ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void handleRestore()}>Restaurar padrão</button> : null}
          <button type="button" className="btn btn-primary btn-small" disabled={isBusy || !isDirty || !draft.trim()} onClick={() => void run(() => saveBotText(text.key, draft), 'Texto salvo.')}>Salvar</button>
        </div>
      </div>
      <div>
        <p className="preview-label">Prévia no WhatsApp</p>
        <div className="wa-preview"><MessageBubble isOutgoing message={{ id: text.key, direction: 'outbound', author: 'bot', staffName: null, kind: 'text', body: fillPlaceholders(draft), options: [], createdAt: new Date().toISOString() }} /></div>
      </div>
    </article>
  );
}

export function BotTextsTab(): ReactNode {
  const list = useResource(listBotTexts, []);
  if (list.isLoading && !list.data) return <LoadingState />;
  if (list.error && !list.data) return <ErrorState message={list.error} onRetry={list.reload} />;
  return (
    <>
      {list.data?.map((text) => (
        <BotTextCard key={text.key} text={text} onChanged={(next) => list.setData((list.data ?? []).map((entry) => (entry.key === next.key ? next : entry)))} />
      ))}
    </>
  );
}
