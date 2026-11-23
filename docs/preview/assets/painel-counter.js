// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Counter sale: catalog items, charge sent to a card terminal (simulated) and stock written off on approval.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const APPROVAL_DELAY_MS = 1200;
  const WALK_IN = 'walk-in';
  const COUNTER_ITEMS = [
    { id: 'coffee', group: 'Restaurante', name: 'Café coado', price: 8, stock: undefined, icon: 'coffee' },
    { id: 'cheese-bread', group: 'Restaurante', name: 'Porção de pão de queijo', price: 28, stock: 24, icon: 'utensils' },
    { id: 'lunch', group: 'Restaurante', name: 'Almoço no fogão a lenha', price: 89, stock: undefined, icon: 'utensils' },
    { id: 'dulce', group: 'Empório', name: 'Doce de leite 400 g', price: 32, stock: 14, icon: 'leaf' },
    { id: 'canastra', group: 'Empório', name: 'Queijo canastra (meia peça)', price: 74, stock: 6, icon: 'leaf' },
    { id: 'honey', group: 'Empório', name: 'Mel do sítio 500 g', price: 38, stock: 3, icon: 'leaf' },
    { id: 'horse', group: 'Extras', name: 'Cavalgada guiada', price: 150, stock: undefined, icon: 'compass' }
  ];
  const TERMINALS = [
    { id: 'stone', label: 'Maquininha Stone (integrada)', isIntegrated: true },
    { id: 'point', label: 'Mercado Pago Point (integrada)', isIntegrated: true },
    { id: 'manual', label: 'Outra maquininha (lançamento manual)', isIntegrated: false }
  ];
  const cart = new Map();
  const sales = [];
  let nsu = 4510;

  function inHouseBookings() {
    const todayISO = V.toISO(V.today);
    return V.bookings.filter((booking) => booking.status === 'confirmed' && booking.startISO <= todayISO && todayISO < booking.endISO).slice(0, 4);
  }

  function cartTotal() {
    return [...cart].reduce((sum, [id, quantity]) => sum + COUNTER_ITEMS.find((item) => item.id === id).price * quantity, 0);
  }

  function itemHtml(item) {
    const quantity = cart.get(item.id) ?? 0;
    const stock = item.stock === undefined ? '' : `<small class="${item.stock <= 3 ? 'is-low' : ''}">${item.stock} em estoque</small>`;
    const isOut = item.stock !== undefined && quantity >= item.stock;
    return `<li class="counter-item"><span class="pay-icon">${V.icon(item.icon)}</span><span><strong>${esc(item.name)}</strong><small>${esc(item.group)} · ${V.formatBRL(item.price)}</small>${stock}</span><span class="counter-qty"><button type="button" class="icon-button" data-counter-remove="${item.id}" aria-label="Tirar ${esc(item.name)}"${quantity ? '' : ' disabled'}>${V.icon('minus')}</button><output aria-live="polite">${quantity}</output><button type="button" class="icon-button" data-counter-add="${item.id}" aria-label="Pôr ${esc(item.name)}"${isOut ? ' disabled' : ''}>${V.icon('plus')}</button></span></li>`;
  }

  function cartHtml() {
    const lines = [...cart].map(([id, quantity]) => {
      const item = COUNTER_ITEMS.find((entry) => entry.id === id);
      return `<li><span>${quantity}× ${esc(item.name)}</span><strong>${V.formatBRL(item.price * quantity)}</strong></li>`;
    }).join('') || '<li class="muted">Escolha os itens ao lado.</li>';
    const guests = inHouseBookings().map((booking) => `<option value="${booking.code ?? booking.id}">Conta da reserva · ${esc(V.findUnit(booking.unitId).name)}</option>`).join('');
    const terminals = TERMINALS.map((terminal) => `<option value="${terminal.id}">${esc(terminal.label)}</option>`).join('');
    return `<ul class="counter-cart">${lines}</ul><p class="counter-total">Total <strong>${V.formatBRL(cartTotal())}</strong></p><label class="ed-field"><span>Cobrar de</span><select data-counter-target><option value="${WALK_IN}">Pagar agora (cliente avulso ou hóspede)</option>${guests}</select></label><label class="ed-field" data-terminal-field><span>Maquininha</span><select data-counter-terminal>${terminals}</select></label><button type="button" class="btn btn-primary" data-counter-charge${cart.size ? '' : ' disabled'}>${V.icon('credit-card')}<span>Enviar para a maquininha</span></button><p class="counter-status" data-counter-status aria-live="polite"></p>`;
  }

  function salesHtml() {
    const rows = sales.map((sale) => `<li><span><strong>${V.formatBRL(sale.total)}</strong> · ${esc(sale.items)}</span><small>${esc(sale.result)}</small></li>`).join('') || '<li class="muted">Nenhuma venda ainda hoje.</li>';
    return `<section class="card-panel"><h2>${V.icon('receipt')}Vendas de hoje no balcão</h2><ul class="counter-sales">${rows}</ul><p class="muted">Cada venda aprovada baixa o estoque e entra na conciliação do dia.</p></section>`;
  }

  function finishSale(params) {
    const { view, result } = params;
    const description = [...cart].map(([id, quantity]) => `${quantity}× ${COUNTER_ITEMS.find((item) => item.id === id).name}`).join(', ');
    cart.forEach((quantity, id) => {
      const item = COUNTER_ITEMS.find((entry) => entry.id === id);
      if (item.stock !== undefined) item.stock -= quantity;
    });
    sales.unshift({ total: cartTotal(), items: description, result });
    cart.clear();
    V.showToast('Venda registrada e estoque atualizado');
    renderPanelCounter(view);
  }

  function charge(view) {
    const status = view.querySelector('[data-counter-status]');
    const target = view.querySelector('[data-counter-target]').value;
    const terminal = TERMINALS.find((entry) => entry.id === view.querySelector('[data-counter-terminal]').value);
    view.querySelector('[data-counter-charge]').disabled = true;
    if (target !== WALK_IN) return finishSale({ view, result: 'Lançado na conta da reserva, cobrado no check-out' });
    if (!terminal.isIntegrated) return finishSale({ view, result: 'Pagamento manual: conferir no extrato da maquininha' });
    status.innerHTML = `${V.icon('clock')}Cobrança enviada. Aguardando o cartão na maquininha…`;
    setTimeout(() => {
      nsu += 1;
      finishSale({ view, result: `${terminal.label.split(' (')[0]}: aprovado no crédito à vista · NSU 00${nsu} (simulação)` });
    }, APPROVAL_DELAY_MS);
    return undefined;
  }

  function renderPanelCounter(view) {
    const groups = [...new Set(COUNTER_ITEMS.map((item) => item.group))];
    const catalog = groups.map((group) => `<h3 class="counter-group">${esc(group)}</h3><ul class="counter-items">${COUNTER_ITEMS.filter((item) => item.group === group).map(itemHtml).join('')}</ul>`).join('');
    view.innerHTML = `<p class="example-note">${V.icon('sparkles')}Simulação: itens de exemplo e maquininha fictícia. Nenhum valor é cobrado.</p><div class="counter-layout"><section class="card-panel"><h2>${V.icon('utensils')}Itens do catálogo</h2>${catalog}</section><section class="card-panel counter-checkout"><h2>${V.icon('credit-card')}Venda</h2>${cartHtml()}</section></div>${salesHtml()}`;
    view.onclick = (event) => {
      const add = event.target.closest('[data-counter-add]');
      const remove = event.target.closest('[data-counter-remove]');
      if (add) cart.set(add.dataset.counterAdd, (cart.get(add.dataset.counterAdd) ?? 0) + 1);
      else if (remove) {
        const next = (cart.get(remove.dataset.counterRemove) ?? 0) - 1;
        if (next > 0) cart.set(remove.dataset.counterRemove, next);
        else cart.delete(remove.dataset.counterRemove);
      } else if (event.target.closest('[data-counter-charge]')) return charge(view);
      else return undefined;
      return renderPanelCounter(view);
    };
    view.onchange = (event) => {
      if (!event.target.matches('[data-counter-target]')) return;
      view.querySelector('[data-terminal-field]').hidden = event.target.value !== WALK_IN;
      view.querySelector('[data-counter-charge] span').textContent = event.target.value === WALK_IN ? 'Enviar para a maquininha' : 'Lançar na conta da reserva';
    };
  }

  V.renderPanelCounter = renderPanelCounter;
}(window));
