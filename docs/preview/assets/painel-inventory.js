// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const ALL = 'all';
  const MOVEMENT_LABELS = { in: 'Entrada', out: 'Saída', loss: 'Perda' };

  function isLow(item) {
    return item.quantity < item.minimum;
  }

  function applyMovement(movement) {
    const item = V.findInventoryItem(movement.itemId);
    item.quantity += movement.kind === 'in' ? movement.quantity : -movement.quantity;
    item.quantity = Math.max(0, item.quantity);
    V.panelOps.MOVEMENTS.unshift({ when: 'agora', ...movement });
  }

  function itemRowHtml(item) {
    const low = isLow(item) ? `<span class="stock-chip is-low">${V.icon('x-circle')}Abaixo do mínimo</span>` : `<span class="stock-chip is-ok">${V.icon('check')}Ok</span>`;
    return `<tr data-item="${item.id}"><td data-label="Item"><strong>${esc(item.name)}</strong></td><td data-label="Atual" class="stock-qty">${item.quantity} ${esc(item.unit)}</td><td data-label="Mínimo">${item.minimum} ${esc(item.unit)}</td><td data-label="Local">${esc(item.location)}</td><td data-label="Situação">${low}</td></tr>`;
  }

  function movementFormHtml() {
    const options = V.panelOps.INVENTORY.map((item) => `<option value="${item.id}">${esc(item.name)}</option>`).join('');
    const kinds = Object.entries(MOVEMENT_LABELS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
    return `<form class="stock-form" novalidate><select name="itemId" aria-label="Item">${options}</select><select name="kind" aria-label="Tipo de movimentação">${kinds}</select><input name="quantity" type="number" min="1" value="1" aria-label="Quantidade"><input name="note" placeholder="Motivo (ex.: limpeza do Chalé 2)" aria-label="Motivo"><button type="submit" class="btn btn-primary btn-small">${V.icon('plus')}<span>Registrar</span></button></form>`;
  }

  function movementsHtml() {
    return V.panelOps.MOVEMENTS.slice(0, 8).map((movement) => `<li class="is-${movement.kind}"><span class="movement-kind">${MOVEMENT_LABELS[movement.kind]}</span><strong>${movement.kind === 'in' ? '+' : '−'}${movement.quantity} ${esc(V.findInventoryItem(movement.itemId).name)}</strong><small>${esc(movement.note)} · ${esc(movement.when)}</small></li>`).join('');
  }

  function renderPanelInventory(view) {
    const state = { category: ALL };

    function paint() {
      const categories = [{ id: ALL, label: 'Todos', icon: 'sparkles' }, ...V.panelOps.INVENTORY_CATEGORIES];
      const tabs = categories.map((category) => `<button type="button" class="module-tab" data-category="${category.id}" aria-pressed="${state.category === category.id}">${V.icon(category.icon)}${category.label}</button>`).join('');
      const items = V.panelOps.INVENTORY.filter((item) => state.category === ALL || item.category === state.category);
      const lowCount = V.panelOps.INVENTORY.filter(isLow).length;
      view.innerHTML = `<p class="example-note">${V.icon('sparkles')}Dados de exemplo. A limpeza e as estadias dão baixa nos itens sozinhas.</p><p class="stock-alert">${V.icon('bell')}<strong>${lowCount} itens abaixo do mínimo</strong><a href="#purchases">Ver lista de compras</a></p><div class="module-tabs">${tabs}</div><div class="table-wrap"><table class="table stock-table"><thead><tr><th>Item</th><th>Atual</th><th>Mínimo</th><th>Local</th><th>Situação</th></tr></thead><tbody>${items.map(itemRowHtml).join('')}</tbody></table></div><section class="card-panel"><h2>${V.icon('refresh')}Movimentações</h2>${movementFormHtml()}<ul class="movement-list">${movementsHtml()}</ul></section>`;
    }

    view.addEventListener('click', (event) => {
      const category = event.target.closest('[data-category]');
      if (!category) return;
      state.category = category.dataset.category;
      paint();
    });
    view.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.target;
      const quantity = Number(form.elements.quantity.value);
      if (!(quantity > 0)) return form.elements.quantity.focus();
      applyMovement({ itemId: form.elements.itemId.value, kind: form.elements.kind.value, quantity, note: form.elements.note.value.trim() || 'Registro manual' });
      V.showToast('Movimentação registrada');
      return paint();
    });
    paint();
    V.repaintInventory = paint;
  }

  V.isInventoryLow = isLow;
  V.applyInventoryMovement = applyMovement;
  V.renderPanelInventory = renderPanelInventory;
}(window));
