// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function openModal(params) {
    const { title, html } = params;
    const opener = document.activeElement;
    const scrim = document.createElement('div');
    scrim.className = 'modal-scrim';
    scrim.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><header class="modal-head"><h2 id="modalTitle" tabindex="-1">${V.escapeHtml(title)}</h2><button type="button" class="icon-button" data-modal-close aria-label="Fechar">${V.icon('x')}</button></header><div class="modal-body">${html}</div></div>`;
    document.body.append(scrim);
    V.lockScroll();
    const dialog = scrim.querySelector('.modal');
    const release = V.trapFocus(dialog);

    function close() {
      release();
      scrim.remove();
      V.unlockScroll();
      document.removeEventListener('keydown', handleKey);
      if (opener && opener.focus) opener.focus();
    }

    function handleKey(event) {
      if (event.key === 'Escape') close();
    }

    scrim.addEventListener('click', (event) => {
      if (event.target === scrim || event.target.closest('[data-modal-close]')) close();
    });
    document.addEventListener('keydown', handleKey);
    dialog.querySelector('h2').focus();
    return { element: dialog, close };
  }

  V.openModal = openModal;
}(window));
