// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  const flow = V.createFlow();
  const fab = document.getElementById('chatFab');
  const panel = document.getElementById('chatPanel');
  const log = document.getElementById('chatLog');
  const optionsBox = document.getElementById('chatOptions');
  let runId = 0;
  let hasStarted = false;

  function scrollToEnd() {
    log.scrollTop = log.scrollHeight;
  }

  function addBubble(kind, content) {
    const bubble = document.createElement('div');
    bubble.className = `bubble is-${kind}`;
    bubble.append(content);
    log.append(bubble);
    scrollToEnd();
    return bubble;
  }

  function addTyping() {
    const bubble = document.createElement('div');
    bubble.className = 'bubble is-bot is-typing';
    bubble.setAttribute('aria-label', 'Assistente digitando');
    bubble.innerHTML = '<i></i><i></i><i></i>';
    log.append(bubble);
    scrollToEnd();
    return bubble;
  }

  function renderOptions(turn) {
    optionsBox.textContent = '';
    turn.options.forEach((option, index) => {
      const button = V.createChoiceButton(option, index);
      button.addEventListener('click', () => handleOptionClick(option.id));
      optionsBox.append(button);
    });
    scrollToEnd();
  }

  async function playTurn(turn) {
    const currentRun = runId;
    optionsBox.textContent = '';
    for (let index = 0; index < turn.messages.length; index += 1) {
      const typing = addTyping();
      await V.wait(index === 0 ? 700 : 550);
      typing.remove();
      if (currentRun !== runId) return;
      addBubble('bot', V.createMessageNode(turn.messages[index]));
    }
    renderOptions(turn);
  }

  function handleOptionClick(optionId) {
    const turn = flow.answer(optionId);
    const text = document.createElement('span');
    text.textContent = turn.userLabel;
    addBubble('user', text);
    playTurn(turn);
  }

  function startConversation() {
    runId += 1;
    log.textContent = '';
    optionsBox.textContent = '';
    playTurn(flow.begin({ source: 'site' }));
  }

  function openChat() {
    panel.hidden = false;
    panel.classList.remove('is-opening');
    void panel.offsetWidth;
    panel.classList.add('is-opening');
    fab.setAttribute('aria-expanded', 'true');
    if (!hasStarted) {
      hasStarted = true;
      startConversation();
    }
    panel.querySelector('#chatClose').focus();
  }

  function closeChat() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    fab.focus();
  }

  fab.addEventListener('click', () => (panel.hidden ? openChat() : closeChat()));
  document.getElementById('chatClose').addEventListener('click', closeChat);
  document.getElementById('chatRestart').addEventListener('click', startConversation);
  document.querySelectorAll('[data-open-chat]').forEach((trigger) => trigger.addEventListener('click', openChat));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) closeChat();
  });
  V.openChat = openChat;
}());
