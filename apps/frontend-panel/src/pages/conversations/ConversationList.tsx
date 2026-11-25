// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { ConversationMode, ConversationSummary } from '@/api/types';
import { formatRelativeTime } from '@/lib/format';
import { MODE_LABEL, MODE_TONE } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

export type ModeFilter = ConversationMode | '';

const FILTERS: { value: ModeFilter; label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'waiting_human', label: 'Aguardando' },
  { value: 'human', label: 'Em atendimento' },
  { value: 'bot', label: 'Robô' },
];

type ConversationListProps = {
  conversations: ConversationSummary[] | undefined;
  isLoading: boolean;
  error: string | undefined;
  activeId: string | undefined;
  search: string;
  mode: ModeFilter;
  onSearchChange: (value: string) => void;
  onModeChange: (value: ModeFilter) => void;
  onRetry: () => void;
};

export function ConversationList(props: ConversationListProps): ReactNode {
  const { conversations, isLoading, error, activeId, search, mode } = props;
  return (
    <section className="conv-list-pane" aria-label="Lista de conversas">
      <div className="conv-list-head">
        <h1>Conversas</h1>
        <div className="conv-search">
          <input type="search" placeholder="Buscar por nome ou telefone" aria-label="Buscar conversas" value={search} onChange={(event) => props.onSearchChange(event.target.value)} />
        </div>
        <div className="conv-filters" role="group" aria-label="Filtrar por situação">
          {FILTERS.map((filter) => (
            <button key={filter.value} type="button" className={mode === filter.value ? 'conv-filter is-active' : 'conv-filter'} aria-pressed={mode === filter.value} onClick={() => props.onModeChange(filter.value)}>
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      {error && !conversations ? <ErrorState message={error} onRetry={props.onRetry} /> : null}
      {isLoading && !conversations ? <LoadingState label="Carregando conversas…" /> : null}
      {conversations && conversations.length === 0 ? <EmptyState title="Nenhuma conversa por aqui" hint="Quando alguém escrever no WhatsApp, a conversa aparece nesta lista." /> : null}
      <ul className="conv-items">
        {conversations?.map((conversation) => (
          <li key={conversation.id}>
            <Link to={`/conversas/${conversation.id}`} className={`conv-item${conversation.id === activeId ? ' is-active' : ''}${conversation.mode === 'waiting_human' ? ' is-waiting' : ''}`}>
              <strong>{conversation.contact.name}</strong>
              <time dateTime={conversation.lastMessageAt ?? undefined}>{formatRelativeTime(conversation.lastMessageAt)}</time>
              <span className="conv-preview">{conversation.lastMessagePreview ?? 'Sem mensagens'}</span>
              <span className="conv-badges">
                <Chip tone={MODE_TONE[conversation.mode]}>{MODE_LABEL[conversation.mode]}</Chip>
                {conversation.unreadCount > 0 ? <span className="unread-badge" aria-label={`${conversation.unreadCount} não lidas`}>{conversation.unreadCount}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
