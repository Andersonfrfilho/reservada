// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const SENDERS = { bot: { label: 'Robô do sítio', icon: 'sparkles' }, agent: { label: 'Joana · atendente', icon: 'user' }, guest: { label: 'Você', icon: 'user' }, system: { label: '', icon: 'users' } };
  const QUICK_REPLIES = [
    { id: 'change-date', label: 'Quero mudar a data' },
    { id: 'pix-copy', label: 'Segunda via do Pix' },
    { id: 'human', label: 'Falar com atendente' }
  ];
  const BOT_REPLY_DELAY_MS = 500;

  function initialHistory(account) {
    const nextStay = account.bookings.find((booking) => booking.status === 'confirmed');
    const unit = nextStay ? V.findUnit(nextStay.unitId).name : 'chalé';
    return [
      { from: 'guest', text: `Oi! Queria confirmar minha reserva do ${unit}.`, time: '09:12' },
      { from: 'bot', text: `Oi, ${account.name.split(' ')[0]}! Sua reserva ${nextStay?.code ?? ''} está confirmada. Check-in a partir das 14h.`, time: '09:12' },
      { from: 'guest', text: 'Obrigada! Vocês aceitam pet?', time: '09:15' },
      { from: 'agent', text: 'Oi, Marina! Nos chalés não, mas na Casa da Roça sim. Posso ajudar com mais alguma coisa?', time: '09:31' }
    ];
  }

  function messageHtml(message) {
    if (message.from === 'system') return `<li class="chat-system">${V.icon('users')}<span>${V.escapeHtml(message.text)}</span></li>`;
    const sender = SENDERS[message.from];
    return `<li class="chat-message is-${message.from}"><small>${message.from === 'guest' ? '' : `${V.icon(sender.icon)}${sender.label} · `}${message.time}</small><p>${V.escapeHtml(message.text)}</p></li>`;
  }

  function nowLabel() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function botAnswer(replyId, state, account) {
    const pending = account.bookings.find((booking) => booking.status === 'pending');
    if (replyId === 'change-date') return [{ from: 'bot', text: 'Consigo ver outras datas para você. Me diga o novo período (entrada e saída) que eu confiro a agenda.' }];
    if (replyId === 'pix-copy' && pending) {
      const deposit = V.calculateStay(pending.unitId, pending.checkInISO, pending.checkOutISO).deposit;
      return [{ from: 'bot', text: `Segunda via do Pix da reserva ${pending.code}: sinal de ${V.formatBRL(deposit)}.` }, { from: 'bot', text: V.buildPixCode(deposit) }];
    }
    if (replyId === 'pix-copy') return [{ from: 'bot', text: 'Você não tem Pix em aberto agora.' }];
    if (replyId === 'human' && !state.isHuman) {
      state.isHuman = true;
      return [{ from: 'system', text: 'Joana, da equipe, entrou na conversa' }, { from: 'agent', text: 'Oi! Sou a Joana. Em que posso ajudar?' }];
    }
    if (state.isHuman) return [{ from: 'agent', text: 'Anotado! Já te respondo por aqui.' }];
    return [{ from: 'bot', text: 'Recebi! Se precisar, toque em “Falar com atendente”.' }];
  }

  function renderAccountChat(container, account) {
    const state = { messages: initialHistory(account), isHuman: true };
    container.innerHTML = `<section class="account-chat" aria-label="Conversa com o sítio"><header class="account-chat-head"><span class="chat-avatar"><img src="assets/logo-veinha-mark.svg" alt="" width="30" height="30"></span><div><strong>Sítio da Véinha</strong><small data-chat-who>Joana · atendente</small></div>${V.whatsappAltHtml ? V.whatsappAltHtml() : ''}</header><ol class="account-chat-log" data-chat-log aria-live="polite"></ol><div class="account-chat-quick" role="group" aria-label="Respostas rápidas">${QUICK_REPLIES.map((reply) => `<button type="button" class="chat-quick" data-quick="${reply.id}">${V.escapeHtml(reply.label)}</button>`).join('')}</div><form class="account-chat-form" data-chat-form><label class="visually-hidden" for="accountChatInput">Mensagem</label><input id="accountChatInput" autocomplete="off" placeholder="Escreva sua mensagem"><button type="submit" class="icon-button chat-send" aria-label="Enviar mensagem" title="Enviar">${V.icon('arrow-right')}</button></form></section>`;
    const log = container.querySelector('[data-chat-log]');

    function paint() {
      log.innerHTML = state.messages.map(messageHtml).join('');
      log.scrollTop = log.scrollHeight;
      container.querySelector('[data-chat-who]').textContent = state.isHuman ? 'Joana · atendente' : 'Robô do sítio';
    }

    function send(text, replyId) {
      state.messages.push({ from: 'guest', text, time: nowLabel() });
      paint();
      setTimeout(() => {
        botAnswer(replyId, state, account).forEach((message) => state.messages.push({ ...message, time: nowLabel() }));
        paint();
      }, BOT_REPLY_DELAY_MS);
    }

    container.querySelector('[data-chat-form]').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = container.querySelector('#accountChatInput');
      if (!input.value.trim()) return;
      send(input.value.trim(), 'free');
      input.value = '';
    });
    container.querySelector('.account-chat-quick').addEventListener('click', (event) => {
      const button = event.target.closest('[data-quick]');
      if (!button) return;
      if (button.dataset.quick === 'human') state.isHuman = false;
      send(button.textContent, button.dataset.quick);
    });
    paint();
  }

  V.renderAccountChat = renderAccountChat;
}(window));
