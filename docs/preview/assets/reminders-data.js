// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  const REMINDER_TEMPLATES = [
    { id: 'pix', icon: 'qr', title: 'Pix vence em 2h', when: 'Logo após a pré-reserva', onlyWhenPending: true, sentThisMonth: 41, message: 'Oi, {name}! Seu Pix de sinal do {unit} vence em 2 horas. Depois disso, a unidade volta para a agenda. Posso ajudar com o código?' },
    { id: 'week', icon: 'briefcase', title: '7 dias antes: o que levar', when: '7 dias antes', daysBefore: 7, sentThisMonth: 58, message: 'Falta 1 semana para o {unit}! Leve roupa de banho, agasalho para a noite e repelente. {packingNote}' },
    { id: 'eve', icon: 'key', title: '1 dia antes: check-in e como chegar', when: '1 dia antes', daysBefore: 1, sentThisMonth: 57, message: 'Amanhã é o grande dia! Entrada {checkInLabel}. Mandamos a localização no mapa e o caminho pela estrada de terra.' },
    { id: 'arrival', icon: 'wifi', title: 'No dia: boas-vindas e Wi-Fi', when: 'Manhã do check-in', daysBefore: 0, sentThisMonth: 55, message: 'Bem-vindo(a) ao Sítio da Véinha! Wi-Fi: veinha-hospedes. {arrivalNote}' },
    { id: 'checkout', icon: 'clock', title: 'Dia da saída', when: 'Manhã da saída', daysBefore: -1, sentThisMonth: 52, message: 'Bom dia! A saída é {checkOutLabel}. Obrigada por ficar com a gente, foi um prazer!' },
    { id: 'review', icon: 'star', title: 'Depois: avalie sua estadia', when: '1 dia depois', daysBefore: -2, sentThisMonth: 44, message: 'Como foi sua estadia? Conte para a gente em 1 minuto. Sua opinião ajuda o sítio a melhorar.' }
  ];

  function renderReminderCard(container) {
    const total = REMINDER_TEMPLATES.reduce((sum, template) => sum + template.sentThisMonth, 0);
    const rows = REMINDER_TEMPLATES.map((template) => `<li><span class="reminder-card-icon">${V.icon(template.icon)}</span><span class="reminder-card-text"><strong>${V.escapeHtml(template.title)}</strong><small>${V.escapeHtml(template.when)}</small></span><b>${template.sentThisMonth}</b></li>`).join('');
    container.className = 'card-panel reminders-card';
    container.innerHTML = `<h2>${V.icon('bell')}Lembretes automáticos</h2><p class="reminders-total"><strong>${total}</strong> enviados este mês por WhatsApp e e-mail</p><ul class="reminder-card-list">${rows}</ul>`;
  }

  V.reminderTemplates = REMINDER_TEMPLATES;
  V.renderReminderCard = renderReminderCard;
}(window));
