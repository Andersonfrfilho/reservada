// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import '@adatechnology/conversations-ui/styles.css';
import { ConversationsProvider, ConversationsWorkspace } from '@adatechnology/conversations-ui';

import { errorMessage } from '@/api/http';
import { useAuth } from '@/auth/AuthContext';
import { ConversationSimulator } from '@/conversations/ConversationSimulator';
import { ConversationSummaryCard } from '@/conversations/ConversationSummaryCard';
import { conversationsRealtime } from '@/conversations/conversationsRealtime';
import { conversationsSdkApi } from '@/conversations/conversationsSdkApi';
import { startTestConversation } from '@/conversations/testContact';
import { useToast } from '@/ui/Toast';

import '@/styles/conversations.css';

function NewTestConversationButton(): ReactNode {
  const toast = useToast();
  const [isStarting, setIsStarting] = useState(false);

  async function handleStart(): Promise<void> {
    setIsStarting(true);
    try {
      await startTestConversation();
      toast.success('Conversa de teste aberta. Selecione-a e toque em “Simular cliente (dev)”.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <button type="button" className="btn btn-secondary" onClick={() => void handleStart()} disabled={isStarting}>
      {isStarting ? 'Abrindo…' : 'Nova conversa de teste'}
    </button>
  );
}

export function ConversationsPage(): ReactNode {
  const { staff } = useAuth();
  const { conversationId } = useParams();
  const isSimulatorEnabled = Boolean(staff?.isSimulatorEnabled);

  return (
    <ConversationsProvider api={conversationsSdkApi} sse={conversationsRealtime}>
      <ConversationsWorkspace
        className="reservada-conversations"
        {...(conversationId ? { initialConversationId: conversationId } : {})}
        // The bot asks and records; replying over it would step on the open question.
        requireTakeoverToReply
        renderAboveTranscript={(conversation, context) => <ConversationSummaryCard conversation={conversation} context={context} />}
        {...(isSimulatorEnabled ? { renderHeaderActions: () => <NewTestConversationButton /> } : {})}
        simulator={{
          // Only where the API runs in simulator mode: the bridge signs the webhook on the server.
          enabled: isSimulatorEnabled,
          label: 'Simular cliente (dev)',
          render: ({ conversationId: id, close }) => <ConversationSimulator conversationId={id} onClose={close} />,
        }}
      />
    </ConversationsProvider>
  );
}
