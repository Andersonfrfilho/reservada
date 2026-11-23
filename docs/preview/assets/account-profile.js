// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const PREFERENCES = [
    { id: 'vegetarian', icon: 'leaf', label: 'Dieta vegetariana' },
    { id: 'crib', icon: 'baby', label: 'Berço' },
    { id: 'pet', icon: 'paw', label: 'Pet' },
    { id: 'accessible', icon: 'accessibility', label: 'Acessibilidade' }
  ];
  // Prototype only: in the product this feed is served by the API, on a per-contact token route that returns the guest's bookings as .ics.
  const SUBSCRIPTION_FEED = 'webcal://reservada.demo/agenda/c7f2a91e/reservas.ics';
  const GOOGLE_SUBSCRIBE_URL = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(SUBSCRIPTION_FEED)}`;

  function contactFieldsHtml() {
    return `<div class="form-field"><label for="profileName">${V.icon('user')}Nome</label><input id="profileName" autocomplete="name"></div><div class="form-field"><label for="profilePhone">${V.icon('phone')}WhatsApp</label><input id="profilePhone" type="tel" inputmode="tel" autocomplete="tel"></div><div class="form-field"><label for="profileEmail">${V.icon('mail')}E-mail</label><input id="profileEmail" type="email" autocomplete="email"></div>`;
  }

  function preferencesHtml(account) {
    const chips = PREFERENCES.map((preference) => `<button type="button" class="pref-chip" data-pref="${preference.id}" aria-pressed="${account.preferences.includes(preference.id)}">${V.icon(preference.icon)}<span>${preference.label}</span></button>`).join('');
    return `<fieldset class="pref-group"><legend>${V.icon('heart')}Preferências</legend><div class="pref-chips">${chips}</div></fieldset><div class="consent-row"><button type="button" role="switch" aria-checked="true" class="switch" id="consentSwitch" aria-labelledby="consentText"><span class="switch-knob"></span></button><p id="consentText"><span data-tip="LGPD: seus dados servem só para a reserva e os lembretes, e você pode pedir para apagar">${V.icon('lock', 'consent-icon')}</span>Uso meus dados só para a reserva e os lembretes (LGPD).</p></div>`;
  }

  function calendarHtml() {
    return `<section class="calendar-sync" aria-labelledby="calendarSyncTitle"><h3 id="calendarSyncTitle">${V.icon('calendar')}Calendário</h3><p>Assine sua agenda de reservas: as reservas novas e as mudanças aparecem sozinhas no seu calendário.</p><div class="form-field"><label for="calendarFeed">${V.icon('refresh')}Link de assinatura</label><div class="copy-field"><input id="calendarFeed" readonly value="${SUBSCRIPTION_FEED}"><button type="button" class="icon-button" data-copy-feed aria-label="Copiar link de assinatura" title="Copiar link">${V.icon('copy')}</button></div></div><div class="calendar-sync-actions"><a class="stay-action" href="${GOOGLE_SUBSCRIBE_URL}" target="_blank" rel="noopener noreferrer">${V.icon('calendar')}<span>Assinar no Google Agenda</span></a><a class="stay-action" href="${SUBSCRIPTION_FEED}">${V.icon('calendar')}<span>Assinar no Apple Calendar</span></a></div></section>`;
  }

  async function copyFeed(button) {
    try {
      await navigator.clipboard.writeText(SUBSCRIPTION_FEED);
      V.showToast('Link copiado');
    } catch (error) {
      button.closest('.copy-field').querySelector('input').select();
      V.showToast('Selecione e copie o link');
    }
  }

  function bindProfileForm(form, account) {
    form.querySelector('#profileName').value = account.name;
    form.querySelector('#profilePhone').value = account.phone;
    form.querySelector('#profileEmail').value = account.email;
    form.querySelector('#profilePhone').addEventListener('input', (event) => { event.target.value = V.formatPhone(event.target.value); });
    form.querySelectorAll('.pref-chip').forEach((chip) => chip.addEventListener('click', () => chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'))));
    const consent = form.querySelector('#consentSwitch');
    consent.addEventListener('click', () => consent.setAttribute('aria-checked', String(consent.getAttribute('aria-checked') !== 'true')));
    form.querySelector('[data-copy-feed]').addEventListener('click', (event) => copyFeed(event.currentTarget));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      account.name = form.querySelector('#profileName').value.trim() || account.name;
      account.phone = form.querySelector('#profilePhone').value;
      account.email = form.querySelector('#profileEmail').value;
      account.preferences = Array.from(form.querySelectorAll('.pref-chip[aria-pressed="true"]')).map((chip) => chip.dataset.pref);
      document.getElementById('welcomeName').textContent = account.name.split(' ')[0];
      V.showToast('Dados salvos');
    });
  }

  function renderProfileTab(container, account) {
    container.innerHTML = `<form class="profile-form" novalidate><div class="profile-column"><h3>${V.icon('user')}Seus dados</h3>${contactFieldsHtml()}</div><div class="profile-column">${preferencesHtml(account)}${calendarHtml()}</div><div class="profile-footer"><button type="submit" class="btn btn-primary">${V.icon('check')}Salvar</button></div></form>`;
    bindProfileForm(container.querySelector('form'), account);
  }

  V.renderProfileTab = renderProfileTab;
}(window));
