(function () {
  'use strict';

  const V = window.Veinha;
  const esc = V.escapeHtml;
  const VIEWS = ['overview', 'agenda', 'bookings', 'conversations', 'products', 'users', 'whatsapp', 'housekeeping', 'inventory', 'purchases', 'counter'];
  const ROBOT_ATTENDED_RATE = 86;
  const CHECK_IN_TIME = '14h';
  const CHECK_OUT_TIME = '11h';
  const UNIT_ROWS = [...V.units, V.eventSpace];

  document.querySelectorAll('[data-year]').forEach((node) => { node.textContent = new Date().getFullYear(); });

  const countedBookings = V.bookings.filter((booking) => booking.status === 'confirmed' || booking.status === 'pending' || booking.status === 'event');
  const expiryByBooking = new Map();
  V.bookings.filter((booking) => booking.status === 'pending').forEach((booking) => {
    expiryByBooking.set(booking.id, Date.now() + booking.holdMinutes * 60000);
  });

  function unitName(unitId) {
    return unitId === V.eventSpace.id ? V.eventSpace.name : V.findUnit(unitId).name;
  }

  function formatRange(booking) {
    const last = V.addDays(booking.endExclusive, -1);
    if (booking.nights <= 1) return V.formatShortDate(booking.start);
    return `${V.formatShortDate(booking.start)} a ${V.formatShortDate(last)}`;
  }

  function formatCountdown(milliseconds) {
    const total = Math.max(0, Math.floor(milliseconds / 1000));
    const hours = String(Math.floor(total / 3600)).padStart(2, '0');
    const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }

  function formatCompactCountdown(milliseconds) {
    const totalMinutes = Math.max(0, Math.floor(milliseconds / 60000));
    return `${Math.floor(totalMinutes / 60)}h${String(totalMinutes % 60).padStart(2, '0')}`;
  }

  function computeOccupancy() {
    const bookable = V.units;
    return bookable.map((unit) => {
      const own = countedBookings.filter((booking) => booking.unitId === unit.id);
      const confirmedDays = own.filter((booking) => booking.status === 'confirmed').reduce((sum, booking) => sum + booking.nights, 0) + 1;
      const pendingDays = own.filter((booking) => booking.status === 'pending').reduce((sum, booking) => sum + booking.nights, 0);
      return { unit, confirmed: (confirmedDays / V.month.days) * 100, pending: (pendingDays / V.month.days) * 100 };
    });
  }

  function renderOverview() {
    const occupancy = computeOccupancy();
    const averageOccupancy = Math.round(occupancy.reduce((sum, row) => sum + row.confirmed + row.pending, 0) / occupancy.length);
    const depositsReceived = countedBookings.reduce((sum, booking) => sum + booking.depositPaid, 0);
    const confirmedCount = countedBookings.filter((booking) => booking.status !== 'pending').length;
    const preBookings = countedBookings.length + V.bookings.filter((booking) => booking.status === 'expired').length;
    const qualified = Math.round(preBookings * 2.9);
    const conversations = Math.round(qualified * 1.9);
    const funnel = [
      { label: 'Conversas', value: conversations, shade: '#0d4a4c', note: 'Quem chamou o robô no mês' },
      { label: 'Qualificadas', value: qualified, shade: '#146466', note: `${Math.round((qualified / conversations) * 100)}% informaram datas e pessoas` },
      { label: 'Pré-reservas', value: preBookings, shade: '#1f7e80', note: `${Math.round((preBookings / qualified) * 100)}% receberam o Pix de sinal` },
      { label: 'Confirmadas', value: confirmedCount, shade: '#2a8f6a', note: `${Math.round((confirmedCount / preBookings) * 100)}% pagaram o sinal` }
    ];

    document.getElementById('view-overview').innerHTML = `
      <div class="kpis">
        <article class="kpi"><span>Reservas do mês</span><strong>${countedBookings.length}</strong><small>+18% sobre o mês anterior</small></article>
        <article class="kpi"><span>Ocupação</span><strong>${averageOccupancy}%</strong><small>+7 pontos sobre o mês anterior</small></article>
        <article class="kpi"><span>Sinais recebidos</span><strong>${V.formatBRL(depositsReceived)}</strong><small>Pix, cartão e boleto sozinhos; transferência pela equipe</small></article>
        <article class="kpi"><span>Atendidas pelo robô</span><strong>${ROBOT_ATTENDED_RATE}%</strong><small>sem a equipe precisar entrar</small></article>
      </div>
      <div class="charts">
        <section class="card-panel" aria-labelledby="occupancyTitle">
          <h2 id="occupancyTitle">Ocupação por unidade</h2>
          <ul class="legend"><li><i class="swatch"></i>Confirmada</li><li><i class="swatch is-pending"></i>Aguardando pagamento</li></ul>
          <div id="occupancyRows"></div>
        </section>
        <section class="card-panel" aria-labelledby="funnelTitle">
          <h2 id="funnelTitle">Do primeiro contato à reserva</h2>
          <div class="funnel" id="funnelSteps"></div>
        </section>
      </div>
      <section id="remindersCard" aria-label="Lembretes automáticos"></section>`;
    if (V.renderReminderCard) V.renderReminderCard(document.getElementById('remindersCard'));

    const rowsBox = document.getElementById('occupancyRows');
    occupancy.forEach((row) => {
      const total = Math.min(100, Math.round(row.confirmed + row.pending));
      const element = document.createElement('div');
      element.className = 'occ-row';
      element.innerHTML = `<span>${esc(row.unit.name)}</span><div class="occ-track" role="img" aria-label="${esc(row.unit.name)}: ${total}% ocupado"><div class="occ-confirmed"></div><div class="occ-pending"></div></div><span class="occ-value">${total}%</span>`;
      element.querySelector('.occ-confirmed').style.setProperty('--confirmed', `${row.confirmed}%`);
      element.querySelector('.occ-pending').style.setProperty('--pending', `${row.pending}%`);
      rowsBox.append(element);
    });

    const funnelBox = document.getElementById('funnelSteps');
    funnel.forEach((step) => {
      const element = document.createElement('div');
      element.className = 'funnel-step';
      element.innerHTML = `<div class="funnel-bar"><span>${esc(step.label)}</span><b>${step.value}</b></div><span class="funnel-note">${esc(step.note)}</span>`;
      const bar = element.querySelector('.funnel-bar');
      bar.style.setProperty('--width', `${Math.max(32, (step.value / conversations) * 100)}%`);
      bar.style.setProperty('--shade', step.shade);
      funnelBox.append(element);
    });
  }

  function createBar(booking, row, options) {
    const A = V.panelAgendaParts;
    const bar = document.createElement('button');
    bar.type = 'button';
    const isShadow = options.isShadow === true;
    const column = A.barColumn(booking);
    bar.className = `ag-bar is-${isShadow ? 'shadow' : booking.status}${column.isClipped ? ' is-clipped' : ''}`;
    bar.style.gridColumn = column.value;
    const statusLabel = V.statusLabels[booking.status];
    bar.setAttribute('aria-label', `${booking.guest}, ${unitName(row)}, ${formatRange(booking)}, ${statusLabel}`);
    bar.title = `${booking.guest} · ${formatRange(booking)} · ${statusLabel}`;
    if (isShadow) {
      bar.innerHTML = `${V.icon('party')}<span class="visually-hidden">Evento</span>`;
    } else {
      const name = booking.status === 'event' ? 'Evento' : esc(booking.guest.split(' ').slice(0, 2).join(' '));
      const countdown = booking.status === 'pending' ? ` <span class="ag-countdown" data-compact-countdown="${booking.id}"></span>` : '';
      bar.innerHTML = `${V.icon(A.STATUS_ICONS[booking.status])}<span class="ag-bar-text">${name}${countdown}</span><span class="ag-nights">${booking.nights}n</span>`;
    }
    bar.addEventListener('click', () => openDrawer(booking, bar));
    return bar;
  }

  function placeColumns(root) {
    root.querySelectorAll('[data-col]').forEach((cell) => { cell.style.gridColumn = V.panelAgendaParts.dayColumn(Number(cell.dataset.col)); });
  }

  function buildUnitRow(unit, eventBooking) {
    const A = V.panelAgendaParts;
    const row = document.createElement('div');
    row.className = 'ag-row';
    row.setAttribute('role', 'row');
    let cells = A.buildUnitLabel(unit);
    for (let day = 1; day <= V.month.days; day += 1) cells += `<div class="${A.dayClasses(V.dayDate(day), 'ag-cell')}" data-col="${day}"></div>`;
    row.innerHTML = cells;
    V.bookings.filter((booking) => booking.unitId === unit.id && booking.inAgenda).forEach((booking) => row.append(createBar(booking, unit.id, {})));
    if (unit.id !== V.eventSpace.id && eventBooking) row.append(createBar(eventBooking, unit.id, { isShadow: true }));
    return row;
  }

  function renderAgenda() {
    const A = V.panelAgendaParts;
    const view = document.getElementById('view-agenda');
    const eventBooking = V.bookings.find((booking) => booking.status === 'event');
    view.innerHTML = `
      ${A.buildTodaySummary()}
      <div class="view-head"><h2>${esc(V.month.label)}</h2>${A.buildLegend()}</div>
      <div class="agenda-scroll" tabindex="0" aria-label="Agenda do mês, role para o lado para ver todos os dias">
        <div class="ag-grid" id="agGrid" role="table" aria-label="Agenda do mês por unidade">${A.buildHeadRow()}${A.buildOccupancyRow()}</div>
      </div>
      <p class="ag-hint">${V.icon('clock')}Cada barra começa na tarde da entrada (14h) e termina na manhã da saída (11h). Toque numa barra para ver a reserva.</p>`;
    const grid = document.getElementById('agGrid');
    grid.style.setProperty('--days', V.month.days);
    UNIT_ROWS.forEach((unit) => grid.append(buildUnitRow(unit, eventBooking)));
    placeColumns(grid);
    tickCountdowns();
    const today = grid.querySelector('.ag-day.is-today');
    const scroller = view.querySelector('.agenda-scroll');
    if (today) scroller.scrollLeft = Math.max(0, today.offsetLeft - 220);
  }

  function tickCountdowns() {
    const now = Date.now();
    expiryByBooking.forEach((expiry, bookingId) => {
      const remaining = expiry - now;
      document.querySelectorAll(`[data-compact-countdown="${bookingId}"]`).forEach((node) => { node.textContent = `· ${formatCompactCountdown(remaining)}`; });
      document.querySelectorAll(`[data-countdown="${bookingId}"]`).forEach((node) => { node.textContent = formatCountdown(remaining); });
    });
  }

  function renderBookings() {
    V.renderPanelBookings({ view: document.getElementById('view-bookings'), unitName, formatRange, onOpen: openDrawer });
  }

  const drawer = document.getElementById('drawer');
  const drawerScrim = document.getElementById('drawerScrim');
  let drawerOpener = null;

  function openDrawer(booking, opener) {
    drawerOpener = opener;
    const isPending = booking.status === 'pending';
    const isBlocked = booking.status === 'blocked';
    const depositLine = booking.depositPaid > 0 ? `${V.formatBRL(booking.depositPaid)} (pago)` : `${V.formatBRL(booking.deposit)} (aguardando)`;
    const rows = isBlocked
      ? [['Unidade', unitName(booking.unitId)], ['Período', formatRange(booking)], ['Registrado por', booking.channel]]
      : [['Reserva', booking.id], ['Unidade', unitName(booking.unitId)], ['Entrada', `${V.formatWeekdayDate(booking.start)} · ${CHECK_IN_TIME}`], ['Saída', `${V.formatWeekdayDate(booking.endExclusive)} · ${CHECK_OUT_TIME}`], ['Pessoas', String(booking.guests)], ['Valor total', V.formatBRL(booking.total)], ['Pagamento', V.describeBookingPayment(booking)], ['Pago', booking.amountPaid > 0 ? V.formatBRL(booking.amountPaid) : depositLine], ['Saldo', booking.amountPaid > 0 ? V.formatBRL(booking.total - booking.amountPaid) : V.formatBRL(booking.total)], ['Canal de origem', booking.channel]];
    drawer.innerHTML = `
      <div class="drawer-top"><div><h2 id="drawerTitle">${esc(booking.guest)}</h2><span class="chip is-${booking.status}">${esc(V.statusLabels[booking.status])}</span></div>
      <button type="button" class="drawer-close" id="drawerClose" aria-label="Fechar detalhes">&times;</button></div>
      ${isPending ? `<div class="countdown">O pagamento expira em <strong data-countdown="${booking.id}"></strong><br><small>Se não pagar, a unidade volta para a agenda sozinha.</small></div>` : ''}
      <dl class="detail-list">${rows.map(([term, value]) => `<div><dt>${esc(term)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      <div class="drawer-actions">${isBlocked ? '' : '<button type="button" class="btn btn-primary" id="drawerConversation">Abrir conversa</button>'}<button type="button" class="btn btn-ghost" id="drawerDismiss">Fechar</button></div>`;
    drawer.hidden = false;
    drawerScrim.hidden = false;
    tickCountdowns();
    drawer.querySelector('#drawerClose').focus();
    drawer.querySelector('#drawerClose').addEventListener('click', closeDrawer);
    drawer.querySelector('#drawerDismiss').addEventListener('click', closeDrawer);
    const conversationButton = drawer.querySelector('#drawerConversation');
    if (conversationButton) {
      conversationButton.addEventListener('click', () => {
        closeDrawer(false);
        showView('conversations');
      });
    }
  }

  function closeDrawer(shouldRestoreFocus) {
    drawer.hidden = true;
    drawerScrim.hidden = true;
    if (shouldRestoreFocus !== false && drawerOpener) drawerOpener.focus();
  }

  drawerScrim.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drawer.hidden) closeDrawer();
  });

  const conversationState = new Map(V.conversations.map((conversation) => [conversation.id, { handler: conversation.handler, messages: [...conversation.messages], isMine: false }]));
  let activeConversationId = V.conversations[0].id;

  function sortedConversations() {
    return [...V.conversations].sort((first, second) => Number(second.isQualified) - Number(first.isQualified));
  }

  function tagFor(conversationId) {
    const state = conversationState.get(conversationId);
    if (state.isMine) return '<span class="badge is-me">Você está atendendo</span>';
    return state.handler === 'bot' ? '<span class="badge is-bot">Robô</span>' : '<span class="badge is-human">Atendente</span>';
  }

  function buildSummary(conversation) {
    if (conversation.event) {
      const eventBooking = V.bookings.find((booking) => booking.status === 'event');
      const date = eventBooking ? V.formatWeekdayDate(eventBooking.start) : 'a combinar';
      return [['Tipo', conversation.event.kind], ['Data', date], ['Convidados', String(conversation.event.guests)], ['Unidade', V.eventSpace.name]];
    }
    if (!conversation.trip) return null;
    const { trip } = conversation;
    const start = V.dayDate(trip.startDay);
    const end = V.addDays(start, trip.nights);
    const stay = V.calculateStay(trip.unitId, V.toISO(start), V.toISO(end));
    return [['Datas', `${V.formatShortDate(start)} a ${V.formatShortDate(end)}`], ['Pessoas', String(trip.guests)], ['Unidade', V.findUnit(trip.unitId).name], ['Valor', V.formatBRL(stay.total)]];
  }

  function renderConversations() {
    const view = document.getElementById('view-conversations');
    view.innerHTML = '<div class="convos" id="convos"><div class="convo-list" id="convoList" role="list"></div><section class="convo-thread" id="convoThread" aria-live="polite"></section></div>';
    renderConversationList();
    renderConversationThread();
    updateNavBadge();
  }

  function renderConversationList() {
    const list = document.getElementById('convoList');
    list.textContent = '';
    sortedConversations().forEach((conversation) => {
      const state = conversationState.get(conversation.id);
      const last = state.messages[state.messages.length - 1];
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'convo-item';
      item.setAttribute('role', 'listitem');
      if (conversation.id === activeConversationId) item.setAttribute('aria-current', 'true');
      item.innerHTML = `<strong>${conversation.isQualified ? '<i class="qualified" title="Qualificada" role="img" aria-label="Qualificada"></i>' : ''}${esc(conversation.name)} ${tagFor(conversation.id)}</strong><time>${esc(last.time)}</time><span class="preview">${esc(last.text)}</span>`;
      item.addEventListener('click', () => {
        activeConversationId = conversation.id;
        renderConversationList();
        renderConversationThread();
        document.getElementById('convos').classList.add('is-open');
      });
      list.append(item);
    });
  }

  function renderConversationThread() {
    const conversation = V.conversations.find((entry) => entry.id === activeConversationId);
    const state = conversationState.get(conversation.id);
    const summary = buildSummary(conversation);
    const thread = document.getElementById('convoThread');
    const summaryHtml = summary
      ? `<dl class="summary"><p>Resumo coletado pelo robô</p>${summary.map(([term, value]) => `<div><dt>${esc(term)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`
      : '<dl class="summary"><p>Resumo coletado pelo robô</p><div><dt>Situação</dt><dd>Ainda sem datas ou pessoas</dd></div></dl>';
    const senderLabel = { client: conversation.name, bot: 'Robô', agent: 'Você' };
    const messagesHtml = state.messages.map((message) => `<div class="msg is-${message.from}"><small>${esc(senderLabel[message.from])}</small>${esc(message.text)}<time>${esc(message.time)}</time></div>`).join('');
    const footer = state.isMine
      ? '<form class="composer" id="composer"><label class="visually-hidden" for="replyBox">Responder ao cliente</label><textarea id="replyBox" rows="1" placeholder="Escreva a sua resposta"></textarea><button type="submit" class="btn btn-primary">Enviar</button></form>'
      : '<p class="composer-note">O robô segue atendendo. Assuma a conversa para responder pessoalmente.</p>';
    thread.innerHTML = `<div class="convo-head"><button type="button" class="back-button" id="backButton">&larr; Conversas</button><h3>${esc(conversation.name)}</h3>${tagFor(conversation.id)}${state.isMine ? '' : '<button type="button" class="btn btn-primary" id="takeOver">Assumir conversa</button>'}</div>${summaryHtml}<div class="thread" id="threadMessages">${messagesHtml}</div>${footer}`;
    const messagesBox = document.getElementById('threadMessages');
    messagesBox.scrollTop = messagesBox.scrollHeight;
    document.getElementById('backButton').addEventListener('click', () => document.getElementById('convos').classList.remove('is-open'));
    const takeOver = document.getElementById('takeOver');
    if (takeOver) {
      takeOver.addEventListener('click', () => {
        state.isMine = true;
        state.handler = 'human';
        renderConversationList();
        renderConversationThread();
        updateNavBadge();
        document.getElementById('replyBox').focus();
      });
    }
    const composer = document.getElementById('composer');
    if (composer) {
      composer.addEventListener('submit', (event) => {
        event.preventDefault();
        const box = document.getElementById('replyBox');
        const text = box.value.trim();
        if (!text) return;
        const now = new Date();
        state.messages.push({ from: 'agent', text, time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
        renderConversationList();
        renderConversationThread();
        document.getElementById('replyBox').focus();
      });
    }
  }

  function updateNavBadge() {
    const waiting = V.conversations.filter((conversation) => {
      const state = conversationState.get(conversation.id);
      return state.handler === 'human' && !state.isMine;
    }).length;
    document.getElementById('navBadge').textContent = waiting > 0 ? String(waiting) : '';
  }

  const renderers = { overview: renderOverview, agenda: renderAgenda, bookings: renderBookings, conversations: renderConversations, products: () => V.renderPanelProducts(document.getElementById('view-products')), users: () => V.renderPanelUsers(document.getElementById('view-users')), whatsapp: () => V.renderPanelWhatsapp(document.getElementById('view-whatsapp')), housekeeping: () => V.renderPanelHousekeeping(document.getElementById('view-housekeeping')), inventory: () => V.renderPanelInventory(document.getElementById('view-inventory')), purchases: () => V.renderPanelPurchases(document.getElementById('view-purchases')), counter: () => V.renderPanelCounter(document.getElementById('view-counter')) };
  const rendered = new Set();

  function showView(viewId) {
    const [base, sub] = viewId.split('/');
    const target = VIEWS.includes(base) ? base : 'overview';
    if (target === 'products') {
      V.renderPanelProducts(document.getElementById('view-products'), sub);
      rendered.add(target);
    } else if (!rendered.has(target)) {
      renderers[target]();
      rendered.add(target);
    }
    VIEWS.forEach((id) => { document.getElementById(`view-${id}`).hidden = id !== target; });
    document.querySelectorAll('.sidebar-nav button').forEach((button) => {
      if (button.dataset.view === target) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    document.getElementById('viewTitle').textContent = document.getElementById(`view-${target}`).dataset.title;
    document.getElementById('viewArea').scrollTop = 0;
    const hash = target === 'products' && sub ? `#products/${sub}` : `#${target}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    tickCountdowns();
  }

  document.querySelectorAll('.sidebar-nav button').forEach((button) => {
    button.addEventListener('click', () => showView(button.dataset.view));
  });
  window.addEventListener('hashchange', () => showView(location.hash.slice(1)));

  renderConversations();
  rendered.add('conversations');
  document.getElementById('view-conversations').hidden = true;
  showView(location.hash.slice(1));
  setInterval(tickCountdowns, 1000);
}());
