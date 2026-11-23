(function () {
  'use strict';

  const V = window.Veinha;
  const CLIENT_OPENING = 'Oi, tem chalé pro feriado?';
  const START_HOUR = 14;
  const START_MINUTE = 32;
  const TYPING_FIRST_MS = 800;
  const TYPING_NEXT_MS = 600;

  document.querySelectorAll('[data-year]').forEach((node) => { node.textContent = new Date().getFullYear(); });

  const chat = document.getElementById('waChat');
  const sheet = document.getElementById('listSheet');
  const sheetScrim = document.getElementById('sheetScrim');
  const sheetRows = document.getElementById('sheetRows');
  const notesPanel = document.querySelector('.wa-notes');
  const notesTitle = document.getElementById('notesTitle');
  const notesList = document.getElementById('notesList');
  const flow = V.createFlow();
  let runId = 0;
  let messageCount = 0;
  let sheetOpener = null;

  const ICON_DOUBLE_CHECK = '<svg width="16" height="11" viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-label="Lida"><path d="M1 6l3 3 6-7M8 8l1 1 6-7"/></svg>';
  const ICON_LIST = '<svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>';

  function nextClock() {
    const total = START_HOUR * 60 + START_MINUTE + Math.floor(messageCount / 2);
    messageCount += 1;
    const hours = String(Math.floor(total / 60)).padStart(2, '0');
    const minutes = String(total % 60).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  function scrollToEnd() {
    chat.scrollTop = chat.scrollHeight;
  }

  function appendBubble(side, content) {
    const row = document.createElement('div');
    row.className = `wa-row is-${side}`;
    const bubble = document.createElement('div');
    bubble.className = 'wa-bubble';
    bubble.append(content);
    const meta = document.createElement('div');
    meta.className = 'wa-meta';
    meta.innerHTML = `<span>${nextClock()}</span>${side === 'out' ? ICON_DOUBLE_CHECK : ''}`;
    bubble.append(meta);
    row.append(bubble);
    chat.append(row);
    scrollToEnd();
    return row;
  }

  function appendTyping() {
    const typing = document.createElement('div');
    typing.className = 'wa-typing';
    typing.setAttribute('aria-label', 'Digitando');
    typing.innerHTML = '<i></i><i></i><i></i>';
    chat.append(typing);
    scrollToEnd();
    return typing;
  }

  function appendClientText(text) {
    const span = document.createElement('p');
    span.textContent = text;
    appendBubble('out', span);
  }

  function disableActions() {
    chat.querySelectorAll('.wa-action').forEach((button) => { button.disabled = true; });
  }

  function closeSheet() {
    sheet.hidden = true;
    sheetScrim.hidden = true;
    if (sheetOpener) sheetOpener.focus();
  }

  function openSheet(options, opener) {
    sheetOpener = opener;
    sheetRows.textContent = '';
    options.forEach((option) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'wa-sheet-row';
      row.innerHTML = `<span class="wa-row-icon">${V.icon(V.optionIcon(option))}</span><span class="wa-row-text"><strong>${V.escapeHtml(option.label)}</strong><small>${V.escapeHtml(option.description ?? '')}</small></span>`;
      row.addEventListener('click', () => {
        sheet.hidden = true;
        sheetScrim.hidden = true;
        chooseOption(option.id);
      });
      sheetRows.append(row);
    });
    sheet.hidden = false;
    sheetScrim.hidden = false;
    sheetRows.querySelector('button').focus();
  }

  function renderActions(turn) {
    const actions = document.createElement('div');
    actions.className = 'wa-actions';
    if (turn.optionStyle === 'list') {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'wa-action';
      open.innerHTML = `${ICON_LIST}Ver opções`;
      open.addEventListener('click', () => openSheet(turn.options, open));
      actions.append(open);
    } else {
      turn.options.forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'wa-action';
        button.innerHTML = `${V.icon(V.optionIcon(option))}<span>${V.escapeHtml(option.label)}</span>`;
        button.addEventListener('click', () => chooseOption(option.id));
        actions.append(button);
      });
    }
    const lastRow = chat.querySelector('.wa-row.is-in:last-of-type');
    (lastRow ?? chat).append(actions);
    scrollToEnd();
  }

  function updateNotes(notes) {
    notesPanel.classList.add('is-updating');
    setTimeout(() => {
      notesTitle.textContent = notes.title;
      notesList.textContent = '';
      notes.bullets.forEach((bullet) => {
        const item = document.createElement('li');
        item.textContent = bullet;
        notesList.append(item);
      });
      notesPanel.classList.remove('is-updating');
    }, 220);
  }

  async function playTurn(turn) {
    const currentRun = runId;
    for (let index = 0; index < turn.messages.length; index += 1) {
      const typing = appendTyping();
      await V.wait(index === 0 ? TYPING_FIRST_MS : TYPING_NEXT_MS);
      typing.remove();
      if (currentRun !== runId) return;
      appendBubble('in', V.createMessageNode(turn.messages[index]));
    }
    renderActions(turn);
    updateNotes(turn.notes);
  }

  function chooseOption(optionId) {
    disableActions();
    const turn = flow.answer(optionId);
    appendClientText(turn.userLabel);
    playTurn(turn);
  }

  async function start() {
    runId += 1;
    messageCount = 0;
    chat.textContent = '';
    closeSheetSilently();
    const day = document.createElement('span');
    day.className = 'wa-day';
    day.textContent = 'Hoje';
    chat.append(day);
    appendClientText(CLIENT_OPENING);
    const currentRun = runId;
    await V.wait(500);
    if (currentRun !== runId) return;
    playTurn(flow.begin({ source: 'whatsapp' }));
  }

  function closeSheetSilently() {
    sheet.hidden = true;
    sheetScrim.hidden = true;
  }

  document.getElementById('sheetClose').addEventListener('click', closeSheet);
  sheetScrim.addEventListener('click', closeSheet);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !sheet.hidden) closeSheet();
  });
  document.getElementById('restartButton').addEventListener('click', start);
  start();
}());
