// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { applyQuickReplyVariables } from '@adatechnology/conversations-ui';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { quickRepliesApi } from './quickRepliesApi';
import { insertIntoComposer } from './insertIntoComposer';

import '@/styles/quickRepliesBar.css';

type SavedReply = { readonly id: string; readonly title: string; readonly body: string };

const MAXIMUM_VISIBLE = 4;
const MAXIMUM_VISIBLE_ON_PHONE = 2;
const PHONE_QUERY = '(max-width: 640px)';

// Placement only: the same bar lives in the SDK (`quickRepliesBar` on ConversationsWorkspace, PR on adatechnology-packages);
// switch to that prop once it is published and delete this file and `insertIntoComposer.ts`.
export function ConversationQuickRepliesBar({ conversationId, isDisabled }: { readonly conversationId: string; readonly isDisabled: boolean }): ReactNode {
  const menuId = useId();
  const [items, setItems] = useState<readonly SavedReply[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let isCurrent = true;
    quickRepliesApi.listQuickReplies().then((loaded) => { if (isCurrent) setItems(loaded); }, () => { if (isCurrent) setItems([]); });
    return () => { isCurrent = false; };
  }, [conversationId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function handlePointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  if (items.length === 0) return null;
  const maximum = window.matchMedia(PHONE_QUERY).matches ? MAXIMUM_VISIBLE_ON_PHONE : MAXIMUM_VISIBLE;
  const visible = items.slice(0, maximum);
  const overflow = items.slice(maximum);

  function handleSelect(reply: SavedReply): void {
    setIsOpen(false);
    insertIntoComposer(rootRef.current, applyQuickReplyVariables(reply.body, {}));
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      moreRef.current?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % entries.length : (index - 1 + entries.length) % entries.length;
    entries[next]?.focus();
  }

  return (
    <div ref={rootRef} role="toolbar" aria-label="Mensagens prontas" className="qr-bar">
      {visible.map((reply) => <button key={reply.id} type="button" className="qr-bar-button" disabled={isDisabled} onClick={() => handleSelect(reply)}>{reply.title}</button>)}
      {overflow.length > 0 ? (
        <div className="qr-bar-more">
          <button ref={moreRef} type="button" className="qr-bar-button" aria-haspopup="menu" disabled={isDisabled} aria-expanded={isOpen} aria-controls={isOpen ? menuId : undefined} aria-label="Mais mensagens prontas" onClick={() => setIsOpen((current) => !current)}>Mais <span aria-hidden="true">▾</span></button>
          {isOpen ? (
            <div id={menuId} role="menu" aria-label="Mais mensagens prontas" className="qr-bar-menu" onKeyDown={handleMenuKeyDown}>
              {overflow.map((reply, index) => <button key={reply.id} type="button" role="menuitem" className="qr-bar-item" autoFocus={index === 0} onClick={() => handleSelect(reply)}>{reply.title}</button>)}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
