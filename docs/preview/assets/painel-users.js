// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = V.escapeHtml;
  const STATUS_LABELS = { active: 'Ativo', invited: 'Convite enviado', inactive: 'Inativo' };
  const TABS = [{ id: 'people', label: 'Usuários', icon: 'users' }, { id: 'roles', label: 'Perfis e permissões', icon: 'shield' }, { id: 'activity', label: 'Atividade', icon: 'history' }];

  function findRole(roleId) {
    return V.panelModules.ROLES.find((role) => role.id === roleId);
  }

  function initials(name) {
    return name.split(' ').slice(0, 2).map((part) => part[0]).join('');
  }

  function buildUserCard(user) {
    const role = findRole(user.role);
    const toggleLabel = user.status === 'inactive' ? 'Reativar' : 'Desativar';
    const twoFactor = user.twoFactor ? `<span class="tag is-ok">${V.icon('shield')}2 etapas</span>` : `<span class="tag is-warn">${V.icon('shield')}Sem 2 etapas</span>`;
    return `<li class="user-card is-${user.status}"><span class="user-initials">${esc(initials(user.name))}</span><div class="user-info"><strong>${esc(user.name)}</strong><small>${esc(user.contact)}</small><div class="user-tags"><span class="tag">${V.icon(role.icon)}${esc(role.label)}</span>${twoFactor}<span class="tag is-${user.status}">${STATUS_LABELS[user.status]}</span></div><small class="user-last">${V.icon('clock')}Último acesso: ${esc(user.lastAccess)}</small></div>${user.role === 'owner' ? '' : `<button type="button" class="btn btn-ghost btn-small" data-toggle-user="${user.id}">${toggleLabel}</button>`}</li>`;
  }

  function buildPeople() {
    const users = V.panelModules.USERS;
    const active = users.filter((user) => user.status === 'active').length;
    return `<div class="module-head"><p>${V.icon('users')}<strong>${active}</strong> ativos de ${users.length} usuários</p><button type="button" class="btn btn-primary" data-invite>${V.icon('plus')}Convidar usuário</button></div><ul class="user-list">${users.map(buildUserCard).join('')}</ul><p class="module-note">${V.icon('lock')}Entrada por código no WhatsApp ou e-mail, sem senha. Quem sai da equipe é desativado, nunca apagado: o histórico de quem fez o quê continua.</p>`;
  }

  function buildRoles() {
    const { ROLES, PERMISSIONS } = V.panelModules;
    const head = ROLES.map((role) => `<th scope="col">${V.icon(role.icon)}<span>${esc(role.label)}</span></th>`).join('');
    const rows = PERMISSIONS.map((permission) => `<tr><th scope="row">${esc(permission.label)}</th>${ROLES.map((role) => (permission.roles.includes(role.id) ? `<td class="is-yes">${V.icon('check')}<span class="visually-hidden">Sim</span></td>` : '<td class="is-no"><span aria-hidden="true">—</span><span class="visually-hidden">Não</span></td>')).join('')}</tr>`).join('');
    const cards = ROLES.map((role) => `<li><span class="pay-icon">${V.icon(role.icon)}</span><span><strong>${esc(role.label)}</strong><small>${esc(role.description)}</small></span></li>`).join('');
    return `<ul class="role-cards">${cards}</ul><div class="table-wrap"><table class="table permission-table"><thead><tr><th scope="col">Permissão</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function buildActivity() {
    const items = V.panelModules.AUDIT_LOG.map((entry) => `<li><span class="pay-icon">${V.icon(entry.icon)}</span><span><strong>${esc(entry.actor)}</strong><span>${esc(entry.action)}</span></span><small>${esc(entry.when)}</small></li>`).join('');
    return `<ul class="audit-list">${items}</ul><p class="module-note">${V.icon('shield')}Toda ação sensível fica registrada com quem fez, quando e de onde.</p>`;
  }

  function buildInviteForm() {
    const options = V.panelModules.ROLES.filter((role) => role.id !== 'owner').map((role) => `<option value="${role.id}">${esc(role.label)} · ${esc(role.description)}</option>`).join('');
    return `<form class="invite-form" novalidate><label>Nome<input name="name" required autocomplete="off"></label><label>WhatsApp ou e-mail<input name="contact" required autocomplete="off"></label><label>Perfil<select name="role">${options}</select></label><p class="module-note">${V.icon('message')}A pessoa recebe um link para entrar. O convite vale por 48 horas.</p><button type="submit" class="btn btn-primary">${V.icon('mail')}Enviar convite</button></form>`;
  }

  function renderPanelUsers(view) {
    let activeTab = 'people';
    const builders = { people: buildPeople, roles: buildRoles, activity: buildActivity };

    function draw() {
      const tabs = TABS.map((tab) => `<button type="button" class="module-tab" data-tab="${tab.id}" aria-pressed="${tab.id === activeTab}">${V.icon(tab.icon)}${tab.label}</button>`).join('');
      view.innerHTML = `<div class="module-tabs" role="group" aria-label="Seções de usuários">${tabs}</div><div class="module-body">${builders[activeTab]()}</div>`;
    }

    function openInvite() {
      const modal = V.openModal({ title: 'Convidar usuário', html: buildInviteForm() });
      const form = modal.element.querySelector('form');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = form.elements.name.value.trim();
        const contact = form.elements.contact.value.trim();
        if (name.length < 3 || contact.length < 5) return form.querySelector(name.length < 3 ? '[name="name"]' : '[name="contact"]').focus();
        V.panelModules.USERS.push({ id: `u${Date.now()}`, name, contact, role: form.elements.role.value, status: 'invited', lastAccess: 'convite enviado agora', twoFactor: false });
        modal.close();
        draw();
      });
    }

    view.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-tab]');
      if (tab) { activeTab = tab.dataset.tab; return draw(); }
      if (event.target.closest('[data-invite]')) return openInvite();
      const toggle = event.target.closest('[data-toggle-user]');
      if (!toggle) return undefined;
      const user = V.panelModules.USERS.find((entry) => entry.id === toggle.dataset.toggleUser);
      user.status = user.status === 'inactive' ? 'active' : 'inactive';
      return draw();
    });
    draw();
  }

  V.renderPanelUsers = renderPanelUsers;
}(window));
