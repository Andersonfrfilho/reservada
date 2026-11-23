// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function () {
  'use strict';

  const V = window.Veinha;
  const SESSION_KEY = 'veinha.session';
  const CODE_LENGTH = 6;
  const account = V.createGuestAccount();
  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const logoutButton = document.getElementById('logoutButton');
  const phoneForm = document.getElementById('phoneForm');
  const codeForm = document.getElementById('codeForm');
  const phoneInput = document.getElementById('loginPhone');
  const codeBoxes = document.getElementById('codeBoxes');
  let boxes = [];
  let sessionFallback = null;
  let remindersSignature = '';

  function readSession() {
    try {
      return sessionStorage.getItem(SESSION_KEY) ?? sessionFallback;
    } catch (error) {
      return sessionFallback;
    }
  }

  function writeSession(phone) {
    sessionFallback = phone;
    try {
      if (phone) sessionStorage.setItem(SESSION_KEY, phone);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (error) {
      return;
    }
  }

  function buildCodeBoxes() {
    codeBoxes.innerHTML = Array.from({ length: CODE_LENGTH }, (_, index) => `<input class="code-box" inputmode="numeric" autocomplete="${index === 0 ? 'one-time-code' : 'off'}" maxlength="1" aria-label="Dígito ${index + 1} de ${CODE_LENGTH}">`).join('');
    boxes = Array.from(codeBoxes.querySelectorAll('input'));
    boxes.forEach((box, index) => {
      box.addEventListener('input', () => handleDigit(box, index));
      box.addEventListener('keydown', (event) => handleBoxKey(event, index));
      box.addEventListener('paste', handlePaste);
    });
  }

  function handleDigit(box, index) {
    box.value = box.value.replace(/\D/g, '').slice(-1);
    if (box.value && index < CODE_LENGTH - 1) boxes[index + 1].focus();
    checkComplete();
  }

  function handleBoxKey(event, index) {
    if (event.key === 'Backspace' && !boxes[index].value && index > 0) boxes[index - 1].focus();
    if (event.key === 'ArrowLeft' && index > 0) boxes[index - 1].focus();
    if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) boxes[index + 1].focus();
  }

  function handlePaste(event) {
    event.preventDefault();
    const digits = (event.clipboardData?.getData('text') ?? '').replace(/\D/g, '').slice(0, CODE_LENGTH);
    digits.split('').forEach((digit, index) => { boxes[index].value = digit; });
    boxes[Math.min(digits.length, CODE_LENGTH - 1)].focus();
    checkComplete();
  }

  function checkComplete() {
    if (boxes.every((box) => box.value)) {
      codeForm.classList.add('is-verifying');
      setTimeout(() => login(phoneInput.value), 600);
    }
  }

  function showCodeStep() {
    const digits = phoneInput.value.replace(/\D/g, '');
    document.getElementById('sentTo').textContent = `(${digits.slice(0, 2)}) •••••-${digits.slice(-4)}`;
    phoneForm.hidden = true;
    codeForm.hidden = false;
    codeForm.classList.remove('is-verifying');
    boxes.forEach((box) => { box.value = ''; });
    boxes[0].focus();
  }

  function showDashboard() {
    loginView.hidden = true;
    dashboardView.hidden = false;
    logoutButton.hidden = false;
    document.getElementById('welcomeName').textContent = account.name.split(' ')[0];
    V.renderBookingsTab(document.getElementById('panel-bookings'), account);
    refreshReminders();
    V.renderProfileTab(document.getElementById('panel-profile'), account);
    V.renderAccountChat(document.getElementById('panel-chat'), account);
    V.observeReveals(dashboardView);
    document.getElementById('accountMain').focus({ preventScroll: true });
  }

  function refreshReminders() {
    const signature = account.bookings.map((booking) => `${booking.code}:${booking.status}`).join('|');
    if (signature === remindersSignature) return;
    remindersSignature = signature;
    V.renderRemindersTab(document.getElementById('panel-reminders'), account);
  }

  function login(phone) {
    writeSession(phone);
    account.phone = phone;
    showDashboard();
  }

  function logout() {
    writeSession(null);
    dashboardView.hidden = true;
    logoutButton.hidden = true;
    loginView.hidden = false;
    phoneForm.hidden = false;
    codeForm.hidden = true;
    phoneInput.value = '';
    phoneInput.focus();
  }

  function selectTab(tab) {
    document.querySelectorAll('.tabs [role="tab"]').forEach((candidate) => {
      const isSelected = candidate === tab;
      candidate.setAttribute('aria-selected', String(isSelected));
      candidate.tabIndex = isSelected ? 0 : -1;
      document.getElementById(candidate.getAttribute('aria-controls')).hidden = !isSelected;
    });
    if (tab.id === 'tab-reminders') refreshReminders();
    tab.focus();
    V.observeReveals(document.getElementById(tab.getAttribute('aria-controls')));
  }

  function bindTabs() {
    const tabs = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (step) selectTab(tabs[(index + step + tabs.length) % tabs.length]);
      });
    });
  }

  phoneForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const digits = phoneInput.value.replace(/\D/g, '');
    const message = digits.length >= 10 ? '' : 'Informe o WhatsApp com DDD.';
    document.getElementById('loginPhoneError').textContent = message;
    phoneInput.setAttribute('aria-invalid', String(Boolean(message)));
    if (!message) showCodeStep();
  });
  phoneInput.addEventListener('input', () => { phoneInput.value = V.formatPhone(phoneInput.value); });
  document.getElementById('changePhone').addEventListener('click', () => { codeForm.hidden = true; phoneForm.hidden = false; phoneInput.focus(); });
  logoutButton.addEventListener('click', logout);

  buildCodeBoxes();
  bindTabs();
  const savedPhone = readSession();
  if (savedPhone) login(savedPhone);
}());
