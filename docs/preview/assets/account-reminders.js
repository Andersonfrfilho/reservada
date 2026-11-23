// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const SEND_HOURS = { pix: [0, 0], week: [9, 0], eve: [18, 0], arrival: [7, 30], checkout: [8, 0], review: [10, 0] };
  const CHANNELS = [{ id: 'whatsapp', label: 'WhatsApp', icon: 'message' }, { id: 'email', label: 'E-mail', icon: 'mail' }];

  function atTime(isoDate, daysOffset, hours, minutes) {
    const base = V.addDays(V.parseISO(isoDate), daysOffset);
    return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hours, minutes);
  }

  function computeSendTime(template, stay) {
    const [hours, minutes] = SEND_HOURS[template.id];
    if (template.id === 'checkout') return atTime(stay.checkOutISO, 0, hours, minutes);
    if (template.id === 'review') return atTime(stay.checkOutISO, 1, hours, minutes);
    return atTime(stay.checkInISO, -template.daysBefore, hours, minutes);
  }

  function personalize(message, stay, account) {
    const terms = V.stayTermsFor(stay.unitId);
    const values = { name: account.name.split(' ')[0], unit: V.findUnit(stay.unitId).name, checkInLabel: terms.checkInLabel, checkOutLabel: terms.checkOutLabel, packingNote: terms.packingNote, arrivalNote: terms.arrivalNote };
    return message.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
  }

  function buildItems(account) {
    const stays = account.bookings.filter((booking) => ['confirmed', 'pending'].includes(booking.status)).sort((first, second) => first.checkInISO.localeCompare(second.checkInISO));
    const nextStay = stays.find((booking) => booking.status === 'confirmed') ?? stays[0];
    if (!nextStay) return { nextStay: null, items: [] };
    const pendingStay = stays.find((booking) => booking.status === 'pending');
    const items = [];
    V.reminderTemplates.forEach((template) => {
      if (template.onlyWhenPending && !pendingStay) return;
      const stay = template.onlyWhenPending ? pendingStay : nextStay;
      const at = template.onlyWhenPending ? new Date(Date.now() + 5400 * 1000) : computeSendTime(template, stay);
      items.push({ id: template.id, booking: stay, icon: template.icon, title: template.title, at, whenLabel: template.onlyWhenPending ? 'Hoje, 30 min antes do vencimento' : `${V.formatDayMonth(at)} · ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`, enabled: true, channels: { whatsapp: true, email: template.id !== 'arrival' }, message: personalize(template.message, stay, account), isCustom: false, expanded: false });
    });
    return { nextStay, items };
  }

  function switchHtml(isOn, label, className, content) {
    return `<button type="button" role="switch" aria-checked="${isOn}" aria-label="${V.escapeHtml(label)}" class="${className}">${content}</button>`;
  }

  function buildItem(item) {
    const isSent = item.at < new Date() && !item.isCustom;
    const channels = CHANNELS.map((channel) => switchHtml(item.channels[channel.id], `${channel.label} para ${item.title}`, 'channel-chip', `${V.icon(channel.icon)}<span>${channel.label}</span>`).replace('<button', `<button data-channel="${channel.id}"`)).join('');
    const sentChip = isSent ? `<span class="sent-chip">${V.icon('check')}Enviado</span>` : '';
    const element = document.createElement('li');
    element.className = `reminder${item.enabled ? '' : ' is-off'}${item.isNew ? ' is-new' : ''}`;
    element.dataset.id = item.id;
    element.innerHTML = `<div class="reminder-main"><button type="button" class="reminder-summary" aria-expanded="${item.expanded}" aria-controls="preview-${item.id}"><span class="reminder-icon">${V.icon(item.icon)}</span><span class="reminder-text"><strong>${V.escapeHtml(item.title)}</strong><small>${V.icon('clock')}${V.escapeHtml(item.whenLabel)}</small></span>${sentChip}${V.icon('chevron-down', 'reminder-chevron')}</button>${switchHtml(item.enabled, `Ativar lembrete: ${item.title}`, 'switch', '<span class="switch-knob"></span>')}</div><div class="reminder-channels">${channels}${V.calendarMenuHtml(V.reminderCalendarEvent(item, item.booking))}</div><div class="reminder-preview" id="preview-${item.id}"${item.expanded ? '' : ' hidden'}><p class="preview-label">${V.icon('message')}Como aparece no WhatsApp</p><div class="wa-sample"><div class="wa-sample-bubble"><strong>Sítio da Véinha</strong><p></p><small>${String(item.at.getHours()).padStart(2, '0')}:${String(item.at.getMinutes()).padStart(2, '0')}</small></div></div></div>`;
    element.querySelector('.wa-sample-bubble p').textContent = item.message;
    return element;
  }

  function renderRemindersTab(container, account) {
    const { nextStay, items } = buildItems(account);
    if (!nextStay) {
      container.innerHTML = `<p class="empty-note">${V.icon('bell')}Sem estadia marcada, sem lembretes.</p>`;
      return;
    }
    container.innerHTML = `<section class="reminders-intro"><h2>${V.icon('bell')}Lembretes de ${V.escapeHtml(V.findUnit(nextStay.unitId).name)}</h2><p>Enviados sozinhos, no seu WhatsApp e e-mail.</p></section><ol class="timeline" id="timeline"></ol><form class="custom-reminder" id="customReminder" novalidate><h3>${V.icon('edit')}Lembrete personalizado</h3><div class="custom-fields"><div class="form-field"><label for="customWhen">${V.icon('calendar')}Data e hora</label><input id="customWhen" type="datetime-local"></div><div class="form-field"><label for="customText">${V.icon('message')}Mensagem curta</label><input id="customText" maxlength="80" placeholder="Ex.: pedir berço extra"></div></div><span class="field-error" id="customError" role="alert"></span><button type="submit" class="btn btn-primary">${V.icon('plus')}Adicionar</button></form>`;
    const timeline = container.querySelector('#timeline');
    let customCount = 0;

    function paint() {
      timeline.textContent = '';
      [...items].sort((first, second) => first.at - second.at).forEach((item) => timeline.append(buildItem(item)));
      items.forEach((item) => { item.isNew = false; });
    }

    timeline.addEventListener('click', (event) => {
      const row = event.target.closest('.reminder');
      if (!row) return;
      const item = items.find((entry) => entry.id === row.dataset.id);
      const channelButton = event.target.closest('[data-channel]');
      if (channelButton) item.channels[channelButton.dataset.channel] = !item.channels[channelButton.dataset.channel];
      else if (event.target.closest('.switch')) item.enabled = !item.enabled;
      else if (event.target.closest('.reminder-summary')) item.expanded = !item.expanded;
      else return;
      const focusSelector = channelButton ? `[data-channel="${channelButton.dataset.channel}"]` : event.target.closest('.switch') ? '.switch' : '.reminder-summary';
      paint();
      timeline.querySelector(`[data-id="${item.id}"] ${focusSelector}`).focus();
    });

    container.querySelector('#customReminder').addEventListener('submit', (event) => {
      event.preventDefault();
      const when = container.querySelector('#customWhen').value;
      const text = container.querySelector('#customText').value.trim();
      const error = container.querySelector('#customError');
      error.textContent = when && text ? '' : 'Informe a data, a hora e a mensagem.';
      if (!when || !text) return;
      customCount += 1;
      const at = new Date(when);
      items.push({ id: `custom-${customCount}`, booking: nextStay, icon: 'edit', title: text, at, whenLabel: `${V.formatDayMonth(at)} · ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`, enabled: true, channels: { whatsapp: true, email: false }, message: text, isCustom: true, expanded: true, isNew: true });
      paint();
      event.target.reset();
      V.showToast('Lembrete adicionado');
    });

    const defaultWhen = atTime(nextStay.checkInISO, -3, 10, 0);
    const pad = (value) => String(value).padStart(2, '0');
    container.querySelector('#customWhen').value = `${defaultWhen.getFullYear()}-${pad(defaultWhen.getMonth() + 1)}-${pad(defaultWhen.getDate())}T10:00`;
    paint();
  }

  V.renderRemindersTab = renderRemindersTab;
}(window));
