// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const ELO_PREFIXES = ['4011', '4312', '4389', '4514', '4576', '5041', '5066', '5067', '509', '6277', '6362', '6363', '6550'];
  const ELO_RANGE = [6504, 6516];
  const STANDARD_GROUPS = [4, 4, 4, 4];

  const CARD_BRANDS = [
    { id: 'elo', label: 'Elo', groups: STANDARD_GROUPS, cvvLength: 3, matches: (digits) => ELO_PREFIXES.some((prefix) => digits.startsWith(prefix)) || isInRange(digits.slice(0, 4), ELO_RANGE) },
    { id: 'hipercard', label: 'Hipercard', groups: STANDARD_GROUPS, cvvLength: 3, matches: (digits) => /^(6062|3841)/.test(digits) },
    { id: 'amex', label: 'Amex', groups: [4, 6, 5], cvvLength: 4, matches: (digits) => /^3[47]/.test(digits) },
    { id: 'mastercard', label: 'Mastercard', groups: STANDARD_GROUPS, cvvLength: 3, matches: (digits) => /^5[1-5]/.test(digits) || isInRange(digits.slice(0, 4), [2221, 2720]) },
    { id: 'visa', label: 'Visa', groups: STANDARD_GROUPS, cvvLength: 3, matches: (digits) => digits.startsWith('4') }
  ];
  const GENERIC_BRAND = { id: 'generic', label: 'Cartão', groups: STANDARD_GROUPS, cvvLength: 3 };

  function isInRange(prefix, range) {
    if (prefix.length < 4) return false;
    const value = Number(prefix);
    return value >= range[0] && value <= range[1];
  }

  function onlyDigits(value) {
    return value.replace(/\D/g, '');
  }

  function detectBrand(digits) {
    return CARD_BRANDS.find((brand) => brand.matches(digits)) ?? GENERIC_BRAND;
  }

  function maxLength(brand) {
    return brand.groups.reduce((sum, size) => sum + size, 0);
  }

  function formatCardNumber(digits, brand) {
    const parts = [];
    let cursor = 0;
    brand.groups.forEach((size) => {
      if (cursor < digits.length) parts.push(digits.slice(cursor, cursor + size));
      cursor += size;
    });
    return parts.join(' ');
  }

  function passesLuhn(digits) {
    let sum = 0;
    for (let index = 0; index < digits.length; index += 1) {
      let digit = Number(digits[digits.length - 1 - index]);
      if (index % 2 === 1) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
    }
    return digits.length >= 13 && sum % 10 === 0;
  }

  function formatExpiry(value) {
    const digits = onlyDigits(value).slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  }

  function isExpiryValid(value) {
    const match = /^(\d{2})\/(\d{2})$/.exec(value);
    if (!match) return false;
    const month = Number(match[1]);
    const year = 2000 + Number(match[2]);
    if (month < 1 || month > 12) return false;
    return new Date(year, month, 0) >= V.today;
  }

  function formatCpf(value) {
    const digits = onlyDigits(value).slice(0, 11);
    return digits.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }

  function cpfCheckDigit(digits, length) {
    const sum = digits.slice(0, length).split('').reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  }

  function isCpfValid(value) {
    const digits = onlyDigits(value);
    if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
    return cpfCheckDigit(digits, 9) === Number(digits[9]) && cpfCheckDigit(digits, 10) === Number(digits[10]);
  }

  function brandBadgeSvg(brand) {
    if (brand.id === 'generic') return V.icon('credit-card');
    const width = Math.max(34, brand.label.length * 7 + 12);
    return `<svg class="brand-badge" viewBox="0 0 ${width} 20" width="${width}" height="20" aria-hidden="true"><rect x="0.75" y="0.75" width="${width - 1.5}" height="18.5" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="${width / 2}" y="14" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor" font-family="inherit">${brand.label}</text></svg>`;
  }

  V.cardBrands = { CARD_BRANDS, GENERIC_BRAND, onlyDigits, detectBrand, maxLength, formatCardNumber, passesLuhn, formatExpiry, isExpiryValid, formatCpf, isCpfValid, brandBadgeSvg };
}(window));
