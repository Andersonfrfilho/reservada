// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  const EXACT_ICONS = {
    'menu:stay': 'bed',
    'menu:restaurant': 'utensils',
    'menu:events': 'party',
    'menu:human': 'headset',
    'menu:back': 'arrow-left',
    others: 'search',
    paid: 'check-circle',
    'pay:pix': 'qr',
    'pay:card': 'credit-card',
    'pay:boleto': 'barcode',
    'pay:debit': 'credit-card',
    'plan:deposit': 'shield',
    'plan:total': 'check-circle',
    'pay:transfer': 'refresh'
  };

  const PREFIX_ICONS = [
    ['dates:', 'calendar'],
    ['guests:', 'users'],
    ['unit:', 'key'],
    ['event:date:', 'calendar'],
    ['event:size:', 'users'],
    ['event:kind:wedding', 'heart'],
    ['event:kind:corporate', 'briefcase'],
    ['event:kind:', 'party']
  ];

  function optionIcon(option) {
    if (EXACT_ICONS[option.id]) return EXACT_ICONS[option.id];
    const match = PREFIX_ICONS.find(([prefix]) => option.id.startsWith(prefix));
    return match ? match[1] : 'sparkles';
  }

  function createChoiceButton(option, index) {
    const button = document.createElement('button');
    button.type = 'button';
    const isCard = Boolean(option.description);
    button.className = isCard ? 'chat-choice is-card' : 'chat-choice is-chip';
    button.style.setProperty('--stagger-index', String(index));
    const iconHtml = `<span class="chat-choice-icon">${V.icon(optionIcon(option))}</span>`;
    const textHtml = isCard
      ? `<span class="chat-choice-text"><strong>${V.escapeHtml(option.label)}</strong><small>${V.escapeHtml(option.description)}</small></span>`
      : `<span class="chat-choice-text">${V.escapeHtml(option.label)}</span>`;
    button.innerHTML = iconHtml + textHtml;
    return button;
  }

  V.optionIcon = optionIcon;
  V.createChoiceButton = createChoiceButton;
}(window));
