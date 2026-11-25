// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConversationSimulatorPanel, createPreviewBridgeClient } from '@adatechnology/conversations-ui/preview';
import { isPreviewContact } from '@adatechnology/meta-whatsapp-contracts';

import { sendSimulatorInbound } from '@/api/conversationsApi';

import { conversationsRealtime } from './conversationsRealtime';
import { conversationsSdkApi, fetchConversationSummary } from './conversationsSdkApi';

type ConversationSimulatorProps = { readonly conversationId: string; readonly onClose: () => void };
type BridgeProps = ConversationSimulatorProps & { readonly whatsappNumber: string; readonly clientName: string | undefined };

// The browser sends the intent; the API builds and signs the Meta payload (the app secret never leaves the server).
function SimulatorBridge({ conversationId, onClose, whatsappNumber, clientName }: BridgeProps): ReactNode {
  const client = useMemo(() => createPreviewBridgeClient({
    from: whatsappNumber,
    sendCommand: (command) => sendSimulatorInbound({ command, ...(clientName ? { profileName: clientName } : {}) }),
  }), [whatsappNumber, clientName]);

  return (
    <ConversationSimulatorPanel
      client={client}
      sse={conversationsRealtime}
      conversationId={conversationId}
      displayNumber={whatsappNumber.slice(1)}
      onClose={onClose}
      loadMessages={(id) => conversationsSdkApi.fetchMessages(id)}
      labels={{ title: 'Simular cliente', placeholder: 'Escreva como o cliente…' }}
    />
  );
}

export function ConversationSimulator({ conversationId, onClose }: ConversationSimulatorProps): ReactNode {
  const [contact, setContact] = useState<{ whatsappNumber: string; clientName: string | undefined } | 'loading' | 'error'>('loading');

  useEffect(() => {
    let isActive = true;
    setContact('loading');
    fetchConversationSummary(conversationId)
      .then((summary) => { if (isActive) setContact({ whatsappNumber: summary.whatsappNumber, clientName: summary.clientName }); })
      .catch(() => { if (isActive) setContact('error'); });
    return () => { isActive = false; };
  }, [conversationId]);

  if (contact === 'loading') return <p className="simulator-note">Abrindo o simulador…</p>;
  if (contact === 'error') return <p className="simulator-note">Não foi possível abrir o simulador.</p>;
  if (!isPreviewContact(contact.whatsappNumber)) {
    return <p className="simulator-note">O simulador só fala por contatos de teste. Use “Nova conversa de teste”.</p>;
  }
  return <SimulatorBridge conversationId={conversationId} onClose={onClose} {...contact} />;
}
