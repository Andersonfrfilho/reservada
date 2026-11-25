// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import {
  getSimulatorConversation, resetSimulatorConversation, sendSimulatorMessage, type SimulatorSendParams,
} from '@/api/conversationsApi';
import { errorMessage } from '@/api/http';
import type { Message, MessageOption } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { useToast } from '@/ui/Toast';

import '@/styles/chat.css';
import '@/styles/simulator.css';

import { PhoneScreen } from './simulator/PhoneScreen';

const DEFAULT_PHONE = '5535999990000';
const DEFAULT_NAME = 'Hóspede Teste';

export function SimulatorPage(): ReactNode {
  const { staff } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [phone, setPhone] = useState(DEFAULT_PHONE);
  const [name, setName] = useState(DEFAULT_NAME);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isWaiting, setIsWaiting] = useState(false);

  const loadConversation = useCallback(async (targetPhone: string): Promise<void> => {
    try {
      const result = await getSimulatorConversation(targetPhone);
      setMessages(result?.messages ?? []);
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }, [toast]);

  useEffect(() => {
    if (phone.replace(/\D/g, '').length < 10) return;
    const timer = window.setTimeout(() => void loadConversation(phone), 400);
    return () => window.clearTimeout(timer);
  }, [phone, loadConversation]);

  async function send(params: Omit<SimulatorSendParams, 'phone' | 'name'>): Promise<void> {
    setIsWaiting(true);
    try {
      const result = await sendSimulatorMessage({ phone, name, ...params });
      setMessages(result.messages);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsWaiting(false);
    }
  }

  async function handleReset(): Promise<void> {
    const isConfirmed = await confirm({
      title: 'Reiniciar conversa de teste?',
      message: 'A conversa deste telefone de teste será apagada e o robô vai tratar a próxima mensagem como a de um contato novo.',
      confirmLabel: 'Reiniciar',
    });
    if (!isConfirmed) return;
    try {
      await resetSimulatorConversation(phone);
      setMessages([]);
      toast.success('Conversa reiniciada.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  function handlePickOption(option: MessageOption): void {
    void send({ replyId: option.id, replyTitle: option.title });
  }

  if (!staff?.isSimulatorEnabled) return <p className="state-view">O simulador está desligado neste ambiente.</p>;

  return (
    <div className="sim-layout">
      <div className="sim-side">
        <h1>Simulador do WhatsApp</h1>
        <p className="muted">Converse com o robô como se fosse um hóspede, sem precisar de número da Meta. Toque nos botões e nas listas como no celular.</p>
        <Field label="Telefone de teste" hint="Só números, com DDI e DDD.">
          {(props) => <input {...props} inputMode="numeric" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ''))} />}
        </Field>
        <Field label="Nome do contato">
          {(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} />}
        </Field>
        <button type="button" className="btn btn-secondary" onClick={() => void handleReset()} disabled={isWaiting}>Reiniciar conversa</button>
      </div>
      <PhoneScreen messages={messages} isWaiting={isWaiting} onSendText={(text) => void send({ text })} onPickOption={handlePickOption} />
    </div>
  );
}
