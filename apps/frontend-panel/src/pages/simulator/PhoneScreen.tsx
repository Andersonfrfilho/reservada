// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import type { Message, MessageOption } from '@/api/types';
import { Icon } from '@/ui/Icon';
import { MessageBubble } from '@/ui/MessageBubble';

type PhoneScreenProps = {
  messages: Message[];
  isWaiting: boolean;
  onSendText: (text: string) => void;
  onPickOption: (option: MessageOption) => void;
};

export function PhoneScreen({ messages, isWaiting, onSendText, onPickOption }: PhoneScreenProps): ReactNode {
  const [draft, setDraft] = useState('');
  const [openListId, setOpenListId] = useState<string | undefined>(undefined);
  const endRef = useRef<HTMLDivElement>(null);
  const lastMessage = messages[messages.length - 1];

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [messages, isWaiting]);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const text = draft.trim();
    if (!text || isWaiting) return;
    onSendText(text);
    setDraft('');
  }

  function handlePick(option: MessageOption): void {
    setOpenListId(undefined);
    onPickOption(option);
  }

  const openList = messages.find((message) => message.id === openListId);

  return (
    <div className="phone" role="region" aria-label="Celular de teste do WhatsApp">
      <div className="sim-header">
        <span className="sim-avatar"><img src="/painel/assets/logo-veinha-mark.svg" alt="" /></span>
        <span className="sim-contact"><strong>Sítio da Véinha</strong><small>{isWaiting ? 'digitando…' : 'conta comercial'}</small></span>
      </div>
      <div className="wa-chat" aria-live="polite">
        {messages.length === 0 ? <span className="wa-day">Diga “oi” para começar</span> : null}
        {messages.map((message) => {
          const isActive = message === lastMessage && !isWaiting;
          const isList = message.kind === 'list';
          const shown = isList ? { ...message, options: [] } : message;
          return (
            <div key={message.id} className="wa-row-group">
              <MessageBubble message={shown} isOutgoing={message.author === 'contact'} isInteractive={isActive} onPickOption={handlePick} />
              {isList && isActive ? (
                <button type="button" className="sim-open-list" onClick={() => setOpenListId(message.id)}><Icon name="list" /> Ver opções</button>
              ) : null}
            </div>
          );
        })}
        {isWaiting ? <span className="wa-typing" aria-label="O robô está digitando"><i /><i /><i /></span> : null}
        <div ref={endRef} />
      </div>
      {openList ? (
        <>
          <button type="button" className="sim-sheet-scrim" aria-label="Fechar opções" onClick={() => setOpenListId(undefined)} />
          <div className="sim-sheet" role="dialog" aria-label="Opções">
            <div className="sim-sheet-head">
              <strong>Escolha uma opção</strong>
              <button type="button" className="icon-btn" onClick={() => setOpenListId(undefined)} aria-label="Fechar"><Icon name="close" /></button>
            </div>
            <ul className="sim-sheet-rows">
              {openList.options.map((option) => (
                <li key={option.id}>
                  <button type="button" className="sim-sheet-row" onClick={() => handlePick(option)}>
                    <strong>{option.title}</strong>
                    {option.description ? <small>{option.description}</small> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
      <form className="sim-input" onSubmit={handleSubmit}>
        <input aria-label="Mensagem" placeholder="Mensagem" value={draft} onChange={(event) => setDraft(event.target.value)} disabled={isWaiting} />
        <button type="submit" className="sim-send" aria-label="Enviar" disabled={!draft.trim() || isWaiting}><Icon name="send" /></button>
      </form>
    </div>
  );
}
