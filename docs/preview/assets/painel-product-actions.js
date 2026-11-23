// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Click and drag actions of the product editor (photos, amenities, seasons, days, calendar).
(function (global) {
  'use strict';

  const V = global.Veinha;
  let poolCursor = 0;

  function toggleDay(draft, value) {
    const [name, day] = value.split(':');
    const days = draft[name];
    const number = Number(day);
    draft[name] = days.includes(number) ? days.filter((entry) => entry !== number) : [...days, number];
  }

  function addPhoto(draft) {
    const pool = V.productDraft.PHOTO_POOL;
    const key = pool[poolCursor % pool.length];
    poolCursor += 1;
    draft.photos.push({ key, caption: V.resolvePhoto(key).alt, label: V.resolvePhoto(key).label });
  }

  function run(event, draft, movePhoto) {
    const find = (selector) => event.target.closest(selector);
    const move = find('[data-photo-move]');
    if (move) {
      const [index, step] = move.dataset.photoMove.split(':').map(Number);
      movePhoto(index, index + step);
      return true;
    }
    const cover = find('[data-photo-cover]');
    if (cover) {
      movePhoto(Number(cover.dataset.photoCover), 0);
      return true;
    }
    const remove = find('[data-photo-remove]');
    if (remove) {
      draft.photos.splice(Number(remove.dataset.photoRemove), 1);
      return true;
    }
    if (find('[data-photo-add]')) {
      addPhoto(draft);
      return true;
    }
    const amenityRemove = find('[data-amenity-remove]');
    if (amenityRemove) {
      draft.amenities.splice(Number(amenityRemove.dataset.amenityRemove), 1);
      return true;
    }
    if (find('[data-amenity-add]')) {
      const [icon, label] = event.currentTarget.querySelector('[data-amenity-pick]').value.split('|');
      if (!draft.amenities.some((pill) => pill.label === label)) draft.amenities.push({ icon, label });
      return true;
    }
    if (find('[data-season-add]')) {
      draft.seasons.push({ name: 'Nova temporada', from: '', to: '', percent: 10 });
      return true;
    }
    const seasonRemove = find('[data-season-remove]');
    if (seasonRemove) {
      draft.seasons.splice(Number(seasonRemove.dataset.seasonRemove), 1);
      return true;
    }
    const day = find('[data-toggle-day]');
    if (day) {
      toggleDay(draft, day.dataset.toggleDay);
      return true;
    }
    const block = find('[data-block-day]');
    if (block && !block.disabled) {
      const iso = block.dataset.blockDay;
      if (draft.blocked.has(iso)) draft.blocked.delete(iso);
      else draft.blocked.add(iso);
      return true;
    }
    return false;
  }

  function bindPhotoDrag(view, draft, movePhoto, onChange) {
    view.ondragstart = (event) => {
      const item = event.target.closest('[data-photo-index]');
      if (item) event.dataTransfer.setData('text/plain', item.dataset.photoIndex);
    };
    view.ondragover = (event) => { if (event.target.closest('[data-photo-index], [data-photo-drop]')) event.preventDefault(); };
    view.ondrop = (event) => {
      const target = event.target.closest('[data-photo-index]');
      const from = event.dataTransfer.getData('text/plain');
      event.preventDefault();
      if (target && from !== '') movePhoto(Number(from), Number(target.dataset.photoIndex));
      else if (event.target.closest('[data-photo-drop]')) addPhoto(draft);
      else return;
      onChange();
    };
  }

  V.productActions = { run, bindPhotoDrag };
}(window));
