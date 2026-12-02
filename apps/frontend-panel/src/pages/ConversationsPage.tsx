// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import '@adatechnology/conversations-ui/styles.css';
import { ConversationsProvider, ConversationsWorkspace } from '@adatechnology/conversations-ui';

import { useAuth } from '@/auth/AuthContext';
import { ConversationSummaryCard } from '@/conversations/ConversationSummaryCard';
import { conversationsRealtime } from '@/conversations/conversationsRealtime';
import { conversationsSdkApi } from '@/conversations/conversationsSdkApi';
import { PackageOfferDialog } from '@/conversations/PackageOfferDialog';
import { Icon } from '@/ui/Icon';
import { resetSimulatorConversation } from '@/api/conversationsApi';
import { createSimulatorTransport, createTestContact } from '@/conversations/simulatorTransport';

import '@/styles/conversations.css';

export function ConversationsPage(): ReactNode {
  const { staff } = useAuth();
  const { conversationId } = useParams();
  const isSimulatorEnabled = Boolean(staff?.isSimulatorEnabled);
  const [offerConversationId, setOfferConversationId] = useState<string | undefined>(undefined);

  return (
    <ConversationsProvider api={conversationsSdkApi} sse={conversationsRealtime}>
      <ConversationsWorkspace
        className="reservada-conversations"
        {...(conversationId ? { initialConversationId: conversationId } : {})}
        // The bot asks and records; replying over it would step on the open question.
        requireTakeoverToReply
        quickRepliesBar
        // Guest who did not pick a package: the packages that fit the dates and the group, reviewed and sent in one tap.
        extraUtilitiesFor={(conversation) => [{ key: 'package-offer', icon: <Icon name="box" />, label: 'Enviar pacotes disponíveis', run: () => setOfferConversationId(conversation.id) }]}
        renderAboveTranscript={(conversation, context) => <ConversationSummaryCard conversation={conversation} context={context} />}
        simulator={{
          // Only where the API mounts the simulator (never production): the bridge signs the delivery on the server.
          enabled: isSimulatorEnabled,
          label: 'Simular cliente (teste)',
          labels: { title: 'Simular cliente', placeholder: 'Escreva como o cliente…' },
          transports: { whatsapp: createSimulatorTransport },
          createTestContact,
          resetConversation: ({ handle }) => resetSimulatorConversation(handle),
        }}
      />
      {offerConversationId ? <PackageOfferDialog conversationId={offerConversationId} onClose={() => setOfferConversationId(undefined)} /> : null}
    </ConversationsProvider>
  );
}
