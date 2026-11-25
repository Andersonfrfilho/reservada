// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import {
  getConversation, listMessages, markConversationRead, releaseConversation, sendConversationMessage, takeOverConversation,
} from '@/api/conversationsApi';
import { ApiError, errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { MODE_LABEL, MODE_TONE } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { MessageBubble } from '@/ui/MessageBubble';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

type ConversationViewProps = { conversationId: string; refreshToken: number; onChanged: () => void };

export function ConversationView({ conversationId, refreshToken, onChanged }: ConversationViewProps): ReactNode {
  const toast = useToast();
  const detail = useResource(() => getConversation(conversationId), [conversationId, refreshToken]);
  const messages = useResource(() => listMessages(conversationId), [conversationId, refreshToken]);
  const [draft, setDraft] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [isWindowClosed, setIsWindowClosed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const unreadCount = detail.data?.unreadCount ?? 0;

  useEffect(() => {
    if (unreadCount > 0) markConversationRead(conversationId).then(onChanged).catch(() => undefined);
  }, [conversationId, unreadCount]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.data]);

  async function runAction(action: () => Promise<unknown>, successText: string): Promise<void> {
    setIsBusy(true);
    try {
      await action();
      toast.success(successText);
      detail.reload();
      messages.reload();
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSend(event: FormEvent): Promise<void> {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setIsBusy(true);
    try {
      await sendConversationMessage(conversationId, text);
      setDraft('');
      messages.reload();
      onChanged();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'WHATSAPP_WINDOW_CLOSED') setIsWindowClosed(true);
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  if (detail.error && !detail.data) return <ErrorState message={detail.error} onRetry={detail.reload} />;
  if (!detail.data) return <LoadingState label="Abrindo conversa…" />;
  const conversation = detail.data;
  const isHuman = conversation.mode === 'human';
  const windowClosed = isWindowClosed || !conversation.isWindowOpen;

  return (
    <>
      <header className="conv-head">
        <Link to="/conversas" className="icon-btn conv-back" aria-label="Voltar para a lista"><Icon name="up" /></Link>
        <div className="conv-head-title">
          <strong>{conversation.contact.name}</strong>
          <small>{conversation.contact.phoneFormatted}{conversation.assignedStaff ? ` · com ${conversation.assignedStaff.name}` : ''}</small>
        </div>
        <Chip tone={MODE_TONE[conversation.mode]}>{MODE_LABEL[conversation.mode]}</Chip>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => setIsSummaryOpen((value) => !value)} aria-expanded={isSummaryOpen}>Resumo</button>
        {isHuman ? (
          <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void runAction(() => releaseConversation(conversationId), 'Conversa devolvida ao robô.')}>Devolver ao robô</button>
        ) : (
          <button type="button" className="btn btn-primary btn-small" disabled={isBusy} onClick={() => void runAction(() => takeOverConversation(conversationId), 'Você assumiu a conversa.')}>Assumir conversa</button>
        )}
      </header>
      {conversation.mode === 'waiting_human' && conversation.handoffReason ? <p className="conv-notice is-info">O contato pediu atendente: {conversation.handoffReason}</p> : null}
      <div className="conv-body">
        <div className="conv-thread">
          <div className="wa-chat" tabIndex={0} aria-label="Histórico da conversa">
            {messages.isLoading && !messages.data ? <LoadingState /> : null}
            {messages.error && !messages.data ? <ErrorState message={messages.error} onRetry={messages.reload} /> : null}
            {messages.data?.map((message) => <MessageBubble key={message.id} message={message} isOutgoing={message.direction === 'outbound'} />)}
            <div ref={endRef} />
          </div>
          {isHuman && windowClosed ? (
            <p className="conv-notice" role="alert">A janela de 24 h do WhatsApp fechou{conversation.windowClosesAt ? ` em ${formatDateTime(conversation.windowClosesAt)}` : ''}. Só é possível responder quando o contato escrever de novo.</p>
          ) : null}
          {!isHuman ? <p className="conv-notice is-info">O robô está cuidando desta conversa. Clique em “Assumir conversa” para responder você mesmo.</p> : null}
          <form className="conv-composer" onSubmit={(event) => void handleSend(event)}>
            <textarea aria-label="Mensagem" rows={1} placeholder={isHuman ? 'Escreva sua resposta…' : 'Assuma a conversa para responder'} value={draft} disabled={!isHuman || isBusy} onChange={(event) => setDraft(event.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={!isHuman || isBusy || !draft.trim()}><Icon name="send" /> Enviar</button>
          </form>
        </div>
        <aside className={isSummaryOpen ? 'conv-summary is-open' : 'conv-summary'} aria-label="Resumo coletado">
          <h2>Resumo coletado</h2>
          {conversation.collectedSummary.length === 0 ? <p className="muted">O robô ainda não coletou nada.</p> : (
            <dl>{conversation.collectedSummary.map((entry) => (<div key={entry.label}><dt>{entry.label}</dt><dd>{entry.value}</dd></div>))}</dl>
          )}
        </aside>
      </div>
    </>
  );
}
