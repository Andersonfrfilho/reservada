// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';

import { listConversations } from '@/api/conversationsApi';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { EmptyState } from '@/ui/StateViews';

import '@/styles/chat.css';
import '@/styles/conversations.css';

import { ConversationList, type ModeFilter } from './conversations/ConversationList';
import { ConversationView } from './conversations/ConversationView';

export function ConversationsPage(): ReactNode {
  const { conversationId } = useParams();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<ModeFilter>('');
  const [refreshToken, setRefreshToken] = useState(0);
  const debouncedSearch = useDebouncedValue(search, 300);
  const list = useResource(
    () => listConversations({ ...(mode ? { mode } : {}), ...(debouncedSearch ? { search: debouncedSearch } : {}) }),
    [mode, debouncedSearch],
  );

  useRealtime((eventName, payload) => {
    if (eventName !== 'conversation') return;
    list.reload();
    if (payload.conversationId === conversationId) setRefreshToken((value) => value + 1);
  });

  return (
    <div className={conversationId ? 'conv-layout has-selection' : 'conv-layout'}>
      <ConversationList
        conversations={list.data} isLoading={list.isLoading} error={list.error} activeId={conversationId}
        search={search} mode={mode} onSearchChange={setSearch} onModeChange={setMode} onRetry={list.reload}
      />
      <section className="conv-detail-pane" aria-label="Conversa">
        {conversationId ? (
          <ConversationView key={conversationId} conversationId={conversationId} refreshToken={refreshToken} onChanged={list.reload} />
        ) : (
          <div className="conv-empty"><EmptyState title="Escolha uma conversa" hint="Selecione alguém na lista para ver o histórico e responder." /></div>
        )}
      </section>
    </div>
  );
}
