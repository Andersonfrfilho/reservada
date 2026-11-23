// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const STATUS = {
    draft: { label: 'Rascunho', icon: 'edit' },
    sent: { label: 'Enviado', icon: 'arrow-right' },
    received: { label: 'Recebido', icon: 'check-circle' },
    cancelled: { label: 'Cancelado', icon: 'x-circle' }
  };
  const DEFAULT_SUPPLIER = 'Atacado Franca';
  let orderCounter = 35;

  function orderTotal(order) {
    return order.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  }

  function shoppingList() {
    return V.panelOps.INVENTORY.filter(V.isInventoryLow).map((item) => ({ item, suggested: item.minimum * 2 - item.quantity }));
  }

  function orderActionsHtml(order) {
    if (order.status === 'draft') return `<button type="button" class="btn btn-ghost btn-small" data-send="${order.id}">${V.icon('arrow-right')}<span>Enviar</span></button><button type="button" class="btn btn-ghost btn-small" data-cancel="${order.id}">${V.icon('x')}<span>Cancelar</span></button>`;
    if (order.status === 'sent') return `<button type="button" class="btn btn-primary btn-small" data-receive="${order.id}">${V.icon('download')}<span>Receber</span></button>`;
    return '';
  }

  function orderRowHtml(order) {
    const items = order.lines.map((line) => `${line.quantity} × ${esc(V.findInventoryItem(line.itemId).name)}`).join(', ');
    const status = STATUS[order.status];
    return `<tr data-order="${order.id}"><td data-label="Pedido"><strong>${order.id}</strong><small>${esc(order.date)}</small></td><td data-label="Fornecedor">${esc(order.supplier)}</td><td data-label="Itens">${items}</td><td data-label="Valor">${V.formatBRL(orderTotal(order))}</td><td data-label="Status"><span class="po-status is-${order.status}">${V.icon(status.icon)}${status.label}</span></td><td data-label="Ações" class="po-actions">${orderActionsHtml(order)}</td></tr>`;
  }

  function renderPanelPurchases(view) {
    function paint() {
      const list = shoppingList();
      const listHtml = list.map(({ item, suggested }) => `<li><strong>${esc(item.name)}</strong><span>tem ${item.quantity} ${esc(item.unit)}, mínimo ${item.minimum}</span><em>comprar ${suggested} ${esc(item.unit)}</em></li>`).join('') || '<li class="muted">Nada abaixo do mínimo.</li>';
      const monthTotal = V.panelOps.PURCHASE_ORDERS.filter((order) => order.status === 'received').reduce((sum, order) => sum + orderTotal(order), 0);
      view.innerHTML = `<p class="example-note">${V.icon('sparkles')}Dados de exemplo. Receber um pedido dá entrada no estoque.</p><div class="po-summary"><section class="card-panel"><h2>${V.icon('receipt')}Lista de compras (estoque baixo)</h2><ul class="shopping-list">${listHtml}</ul><button type="button" class="btn btn-primary btn-small" data-generate${list.length ? '' : ' disabled'}>${V.icon('plus')}<span>Gerar pedido da lista</span></button></section><section class="card-panel po-month"><h2>${V.icon('wallet')}Recebido no mês</h2><strong data-month-total>${V.formatBRL(monthTotal)}</strong></section></div><div class="table-wrap"><table class="table po-table"><thead><tr><th>Pedido</th><th>Fornecedor</th><th>Itens</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>${V.panelOps.PURCHASE_ORDERS.map(orderRowHtml).join('')}</tbody></table></div>`;
    }

    function findOrder(id) {
      return V.panelOps.PURCHASE_ORDERS.find((order) => order.id === id);
    }

    view.addEventListener('click', (event) => {
      const receive = event.target.closest('[data-receive]');
      const send = event.target.closest('[data-send]');
      const cancel = event.target.closest('[data-cancel]');
      if (receive) {
        const order = findOrder(receive.dataset.receive);
        order.status = 'received';
        order.lines.forEach((line) => V.applyInventoryMovement({ itemId: line.itemId, kind: 'in', quantity: line.quantity, note: `Pedido ${order.id} recebido` }));
        V.repaintInventory?.();
        V.showToast(`${order.id} recebido: estoque atualizado`);
      } else if (send) {
        findOrder(send.dataset.send).status = 'sent';
      } else if (cancel) {
        findOrder(cancel.dataset.cancel).status = 'cancelled';
      } else if (event.target.closest('[data-generate]')) {
        orderCounter += 1;
        const lines = shoppingList().map(({ item, suggested }) => ({ itemId: item.id, quantity: suggested, unitPrice: 10 }));
        V.panelOps.PURCHASE_ORDERS.unshift({ id: `PC-0${orderCounter}`, supplier: DEFAULT_SUPPLIER, status: 'draft', date: 'hoje', lines });
        V.showToast('Pedido criado como rascunho');
      } else return;
      paint();
    });
    paint();
  }

  V.renderPanelPurchases = renderPanelPurchases;
}(window));
