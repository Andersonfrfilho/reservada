// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function openLightbox(items, startIndex, opener) {
    let index = startIndex;
    const box = document.createElement('div');
    box.className = 'lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Galeria de fotos');
    box.innerHTML = `<button type="button" class="lightbox-close icon-button" aria-label="Fechar galeria">${V.icon('x')}</button><button type="button" class="lightbox-nav is-prev icon-button" aria-label="Foto anterior">${V.icon('chevron-left')}</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="lightbox-nav is-next icon-button" aria-label="Próxima foto">${V.icon('chevron-right')}</button>`;
    document.body.append(box);
    V.lockScroll();
    const image = box.querySelector('img');
    const caption = box.querySelector('figcaption');
    const release = V.trapFocus(box);

    function paint() {
      image.classList.remove('is-swapping');
      image.src = items[index].src;
      image.alt = items[index].alt;
      caption.textContent = items[index].caption;
      void image.offsetWidth;
      image.classList.add('is-swapping');
    }

    function step(delta) {
      index = (index + items.length + delta) % items.length;
      paint();
    }

    function close() {
      release();
      box.remove();
      V.unlockScroll();
      document.removeEventListener('keydown', handleKey);
      opener.focus();
    }

    function handleKey(event) {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    }

    box.querySelector('.lightbox-close').addEventListener('click', close);
    box.querySelector('.is-prev').addEventListener('click', () => step(-1));
    box.querySelector('.is-next').addEventListener('click', () => step(1));
    box.addEventListener('click', (event) => { if (event.target === box) close(); });
    document.addEventListener('keydown', handleKey);
    paint();
    box.querySelector('.lightbox-close').focus();
  }

  function initGallery(root) {
    const buttons = Array.from(root.querySelectorAll('[data-gallery-item]'));
    const items = buttons.map((button) => {
      const picture = button.querySelector('img');
      const alt = picture.getAttribute('alt');
      return { src: picture.getAttribute('src'), alt, caption: button.dataset.caption ?? alt };
    });
    buttons.forEach((button, index) => button.addEventListener('click', () => openLightbox(items, index, button)));
    return { openAt: (index, opener) => openLightbox(items, index, opener) };
  }

  V.initGallery = initGallery;
}(window));
