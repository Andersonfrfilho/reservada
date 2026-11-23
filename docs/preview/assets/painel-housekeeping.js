// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const TIGHT_HOURS = 3;
  const CHECKLIST_LABELS = { house: 'Casa da Roça', chalet: 'Chalés', sede: 'Áreas externas e eventos', closing: 'Fechamento e caução' };

  function statusOf(statusId) {
    return V.panelOps.HOUSEKEEPING_STATUSES.find((status) => status.id === statusId);
  }

  function taskCardHtml(task) {
    const statuses = V.panelOps.HOUSEKEEPING_STATUSES;
    const index = statuses.findIndex((status) => status.id === task.status);
    const next = statuses[index + 1];
    const isTight = task.status !== 'inspected' && task.hoursLeft <= TIGHT_HOURS;
    const alert = isTight ? `<p class="hk-alert">${V.icon('clock')}Prazo apertado: ${task.hoursLeft} h até o próximo check-in</p>` : '';
    const action = next ? `<button type="button" class="btn btn-ghost btn-small" data-advance="${task.id}">${V.icon(next.icon)}<span>Marcar ${next.label.toLowerCase()}</span></button>` : `<span class="hk-done">${V.icon('check-circle')}Pronta para receber</span>`;
    return `<article class="hk-card is-${task.status}" data-task="${task.id}"><header><strong>${esc(task.place)}</strong><span class="hk-status is-${task.status}">${V.icon(statusOf(task.status).icon)}${statusOf(task.status).label}</span></header><p>${V.icon('user')}${esc(task.assignee)} · ${V.icon('history')}${esc(task.origin)}</p><p>${V.icon('key')}Pronta até ${esc(task.due)}</p>${alert}${action}</article>`;
  }

  function boardHtml(tasks) {
    return `<div class="hk-board">${V.panelOps.HOUSEKEEPING_STATUSES.map((status) => {
      const column = tasks.filter((task) => task.status === status.id);
      return `<section class="hk-column is-${status.id}" aria-label="${status.label}"><h3>${V.icon(status.icon)}${status.label}<span>${column.length}</span></h3>${column.map(taskCardHtml).join('') || '<p class="muted">Nada aqui.</p>'}</section>`;
    }).join('')}</div>`;
  }

  function checklistHtml(kind) {
    const tabs = Object.entries(CHECKLIST_LABELS).map(([id, label]) => `<button type="button" class="module-tab" data-checklist="${id}" aria-pressed="${id === kind}">${label}</button>`).join('');
    const items = V.panelOps.CHECKLISTS[kind].map(([title, detail], index) => `<li><label><input type="checkbox" data-check-index="${index}"><span><strong>${esc(title)}</strong><small>${esc(detail)}</small></span></label></li>`).join('');
    return `<section class="card-panel"><h2>${V.icon('check-circle')}Checklist de vistoria</h2><div class="module-tabs">${tabs}</div><ul class="hk-checklist">${items}</ul><p class="hk-tip">${V.icon('key')}<span>${esc(V.panelOps.CHECKLIST_TIP)}</span></p></section>`;
  }

  function damagesHtml() {
    const rows = V.panelOps.DAMAGES.map((damage) => `<li><strong>${esc(damage.place)}</strong><span>${esc(damage.description)}</span><small>${V.formatBRL(damage.estimate)} · ${esc(damage.deposit)} · ${esc(damage.when)}</small></li>`).join('');
    const places = V.panelOps.HOUSEKEEPING_TASKS.map((task) => `<option>${esc(task.place)}</option>`).join('');
    return `<section class="card-panel"><h2>${V.icon('camera')}Avarias (ligadas à caução)</h2><ul class="hk-damages">${rows}</ul><form class="hk-damage-form" novalidate><select name="place" aria-label="Unidade">${places}</select><input name="description" placeholder="O que aconteceu?" aria-label="Descrição da avaria"><input name="estimate" type="number" min="0" placeholder="Valor estimado (R$)" aria-label="Valor estimado"><button type="button" class="btn btn-ghost btn-small" data-photo>${V.icon('camera')}<span>Anexar foto</span></button><button type="submit" class="btn btn-primary btn-small">${V.icon('plus')}<span>Registrar</span></button></form></section>`;
  }

  function renderPanelHousekeeping(view) {
    const state = { period: 'today', checklist: 'chalet', photo: false };

    function paint() {
      const tasks = V.panelOps.HOUSEKEEPING_TASKS.filter((task) => state.period === 'week' || task.day === 'today');
      const periodTabs = [['today', 'Hoje'], ['week', 'Semana']].map(([id, label]) => `<button type="button" class="module-tab" data-period="${id}" aria-pressed="${state.period === id}">${V.icon('calendar')}${label}</button>`).join('');
      view.innerHTML = `<p class="example-note">${V.icon('sparkles')}Dados de exemplo. As tarefas nascem sozinhas no check-out e no fim de cada evento.</p><div class="module-tabs">${periodTabs}</div>${boardHtml(tasks)}<div class="hk-side">${checklistHtml(state.checklist)}${damagesHtml()}</div>`;
    }

    view.addEventListener('click', (event) => {
      const advance = event.target.closest('[data-advance]');
      const period = event.target.closest('[data-period]');
      const checklist = event.target.closest('[data-checklist]');
      if (advance) {
        const task = V.panelOps.HOUSEKEEPING_TASKS.find((entry) => entry.id === advance.dataset.advance);
        const statuses = V.panelOps.HOUSEKEEPING_STATUSES;
        task.status = statuses[statuses.findIndex((status) => status.id === task.status) + 1].id;
        V.showToast(`${task.place}: ${statusOf(task.status).label.toLowerCase()}`);
      } else if (period) state.period = period.dataset.period;
      else if (checklist) state.checklist = checklist.dataset.checklist;
      else if (event.target.closest('[data-photo]')) {
        state.photo = true;
        return V.showToast('Foto anexada (simulação)');
      } else return undefined;
      return paint();
    });
    view.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.target;
      if (!form.elements.description.value.trim()) return form.elements.description.focus();
      V.panelOps.DAMAGES.unshift({ id: `AV-0${V.panelOps.DAMAGES.length + 8}`, place: form.elements.place.value, description: form.elements.description.value.trim(), estimate: Number(form.elements.estimate.value) || 0, deposit: state.photo ? 'Descontar da caução · com foto' : 'Descontar da caução', when: 'agora' });
      state.photo = false;
      V.showToast('Avaria registrada');
      return paint();
    });
    paint();
  }

  V.renderPanelHousekeeping = renderPanelHousekeeping;
}(window));
