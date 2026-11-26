// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { WhatsAppQuickReplyInput } from '@adatechnology/meta-whatsapp-contracts';

// The shortcut is what the team types after "/" in the conversation; nothing here promises availability or payment.
export const SEED_QUICK_REPLIES: readonly WhatsAppQuickReplyInput[] = [
  { title: 'Saudação', shortcut: 'ola', body: 'Olá! Aqui é a equipe do Sítio da Véinha. Em que podemos ajudar?' },
  { title: 'Um momento', shortcut: 'momento', body: 'Só um momento, já vamos verificar isso para você.' },
  {
    title: 'Dados para a reserva',
    shortcut: 'reserva',
    body: 'Para registrar o pedido de reserva, nos conte as datas de entrada e saída e quantas pessoas vêm. A equipe confirma a disponibilidade e o valor final.',
  },
  {
    title: 'Pedido antecipado',
    shortcut: 'pedido',
    body: 'Para o pedido antecipado do restaurante, informe o que deseja e o horário em que pretende chegar. A equipe confirma pelo WhatsApp.',
  },
  { title: 'Agradecimento', shortcut: 'obrigado', body: 'Obrigado pelo contato! Qualquer dúvida, é só chamar por aqui.' },
];
