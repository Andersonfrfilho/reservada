// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Bot menu editor with the Meta limits for List Messages and reply buttons.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const LIMITS = { listButton: 20, sectionTitle: 24, rowTitle: 24, rowDescription: 72, maxRows: 10, replyButton: 20, maxReplyButtons: 3 };
  const menu = {
    body: 'Oi! Sou o assistente do Sítio da Véinha. Como posso ajudar?',
    listButton: 'Ver opções',
    sections: [
      { title: 'Reservas', rows: [{ title: 'Hospedagem', description: 'Casa da Roça e chalés' }, { title: 'Eventos na Sede', description: 'Casamentos, festas e encontros' }, { title: 'Restaurante', description: 'Almoço no fogão a lenha' }] },
      { title: 'Atendimento', rows: [{ title: 'Minha reserva', description: 'Datas, Pix e caução' }, { title: 'Falar com a equipe', description: 'Uma pessoa responde por aqui' }] }
    ],
    replyButtons: [{ title: '📅 Ver datas' }, { title: '🙋 Falar com a equipe' }]
  };

  function charCount(value) {
    return Array.from(value).length;
  }

  function counterHtml(path, value, limit) {
    const over = charCount(value) > limit;
    return `<small class="char-counter${over ? ' is-over' : ''}" data-counter="${path}">${charCount(value)}/${limit}</small>`;
  }

  function inputHtml(params) {
    const { path, label, value, limit } = params;
    return `<label class="menu-field"><span>${label}${counterHtml(path, value, limit)}</span><input data-path="${path}" data-limit="${limit}" value="${esc(value)}" aria-label="${label}"></label>`;
  }

  function totalRows() {
    return menu.sections.reduce((sum, section) => sum + section.rows.length, 0);
  }

  function editorHtml() {
    const sections = menu.sections.map((section, sectionIndex) => {
      const rows = section.rows.map((row, rowIndex) => `<div class="menu-row">${inputHtml({ path: `s${sectionIndex}.r${rowIndex}.title`, label: 'Título da linha', value: row.title, limit: LIMITS.rowTitle })}${inputHtml({ path: `s${sectionIndex}.r${rowIndex}.description`, label: 'Descrição', value: row.description, limit: LIMITS.rowDescription })}<button type="button" class="icon-button" data-remove-row="${sectionIndex}.${rowIndex}" aria-label="Remover linha" title="Remover linha">${V.icon('x')}</button></div>`).join('');
      return `<fieldset class="menu-section"><legend>Seção ${sectionIndex + 1}</legend>${inputHtml({ path: `s${sectionIndex}.title`, label: 'Título da seção', value: section.title, limit: LIMITS.sectionTitle })}${rows}<button type="button" class="btn btn-ghost btn-small" data-add-row="${sectionIndex}"${totalRows() >= LIMITS.maxRows ? ' disabled' : ''}>${V.icon('plus')}<span>Linha</span></button></fieldset>`;
    }).join('');
    const buttons = menu.replyButtons.map((button, index) => `<div class="menu-row">${inputHtml({ path: `b${index}.title`, label: `Botão ${index + 1}`, value: button.title, limit: LIMITS.replyButton })}<button type="button" class="icon-button" data-remove-button="${index}" aria-label="Remover botão" title="Remover botão">${V.icon('x')}</button></div>`).join('');
    return `<div class="menu-editor"><label class="menu-field"><span>Mensagem</span><textarea data-path="body" rows="2" aria-label="Mensagem do menu">${esc(menu.body)}</textarea></label>${inputHtml({ path: 'listButton', label: 'Texto do botão da lista', value: menu.listButton, limit: LIMITS.listButton })}<p class="menu-limit" data-rows-count>${totalRows()} de ${LIMITS.maxRows} linhas (limite da Meta)</p>${sections}<fieldset class="menu-section"><legend>Botões de resposta (até ${LIMITS.maxReplyButtons})</legend>${buttons}<button type="button" class="btn btn-ghost btn-small" data-add-button${menu.replyButtons.length >= LIMITS.maxReplyButtons ? ' disabled' : ''}>${V.icon('plus')}<span>Botão</span></button></fieldset><p class="menu-errors" data-menu-errors role="alert"></p><button type="button" class="btn btn-primary" data-save-menu>${V.icon('check')}<span>Salvar menu</span></button></div>`;
  }

  function previewHtml() {
    const sections = menu.sections.map((section) => `<p class="wa-list-section">${esc(section.title)}</p>${section.rows.map((row) => `<div class="wa-list-row"><strong>${esc(row.title)}</strong><small>${esc(row.description)}</small></div>`).join('')}`).join('');
    const buttons = menu.replyButtons.map((button) => `<span class="wa-reply">${esc(button.title)}</span>`).join('');
    return `<div class="wa-phone"><div class="wa-bubble-in"><p>${esc(menu.body)}</p><span class="wa-list-button">${V.icon('message')}${esc(menu.listButton)}</span></div><div class="wa-replies">${buttons}</div><div class="wa-sheet"><p class="wa-sheet-title">${esc(menu.listButton)}</p>${sections}</div></div>`;
  }

  function collectErrors(root) {
    const over = [...root.querySelectorAll('[data-limit]')].filter((input) => charCount(input.value) > Number(input.dataset.limit));
    const empty = [...root.querySelectorAll('[data-limit]')].filter((input) => !input.value.trim());
    const errors = over.map((input) => `${input.getAttribute('aria-label')}: máximo ${input.dataset.limit} caracteres (limite da Meta).`);
    if (empty.length) errors.push('Preencha os campos vazios.');
    return errors;
  }

  function setByPath(path, value) {
    if (path === 'body' || path === 'listButton') {
      menu[path] = value;
      return;
    }
    const [head, second, third] = path.split('.');
    if (head.startsWith('b')) {
      menu.replyButtons[Number(head.slice(1))].title = value;
      return;
    }
    const section = menu.sections[Number(head.slice(1))];
    if (second === 'title') section.title = value;
    else section.rows[Number(second.slice(1))][third] = value;
  }

  function renderMenuEditor(container) {
    function paint() {
      container.innerHTML = `<div class="menu-layout">${editorHtml()}<div class="menu-preview"><h3>${V.icon('phone')}Prévia no WhatsApp</h3><div data-preview>${previewHtml()}</div></div></div>`;
      refresh();
    }

    function refresh() {
      container.querySelector('[data-preview]').innerHTML = previewHtml();
      const errors = collectErrors(container);
      container.querySelector('[data-menu-errors]').innerHTML = errors.map(esc).join('<br>');
      container.querySelector('[data-save-menu]').disabled = errors.length > 0;
    }

    container.addEventListener('input', (event) => {
      const path = event.target.dataset.path;
      if (!path) return;
      setByPath(path, event.target.value);
      const counter = container.querySelector(`[data-counter="${path}"]`);
      if (counter) {
        const isOver = charCount(event.target.value) > Number(event.target.dataset.limit);
        counter.textContent = `${charCount(event.target.value)}/${event.target.dataset.limit}`;
        counter.classList.toggle('is-over', isOver);
        event.target.setAttribute('aria-invalid', String(isOver));
      }
      refresh();
    });
    container.addEventListener('click', (event) => {
      const addRow = event.target.closest('[data-add-row]');
      const removeRow = event.target.closest('[data-remove-row]');
      const removeButton = event.target.closest('[data-remove-button]');
      if (addRow && totalRows() < LIMITS.maxRows) menu.sections[Number(addRow.dataset.addRow)].rows.push({ title: 'Nova opção', description: '' });
      else if (removeRow) {
        const [sectionIndex, rowIndex] = removeRow.dataset.removeRow.split('.').map(Number);
        menu.sections[sectionIndex].rows.splice(rowIndex, 1);
      } else if (event.target.closest('[data-add-button]') && menu.replyButtons.length < LIMITS.maxReplyButtons) menu.replyButtons.push({ title: 'Novo botão' });
      else if (removeButton) menu.replyButtons.splice(Number(removeButton.dataset.removeButton), 1);
      else if (event.target.closest('[data-save-menu]')) return V.showToast('Menu salvo (simulação)');
      else return undefined;
      return paint();
    });
    paint();
  }

  V.renderWhatsappMenuEditor = renderMenuEditor;
  V.WHATSAPP_LIMITS = LIMITS;
}(window));
