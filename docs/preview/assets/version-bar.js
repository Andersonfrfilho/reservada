// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Version selector in the prototype banner: dims what the chosen version does not include, without blocking navigation.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const STORAGE_KEY = 'veinha.version';
  const PARAM = 'v';
  const { VERSIONS, FEATURES, SELECTORS, findVersion, firstVersionWith } = V.versions;

  function readStored() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return null;
    }
  }

  function store(id) {
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch (error) {
      return;
    }
  }

  function currentVersion() {
    const fromUrl = new URLSearchParams(location.search).get(PARAM);
    const id = findVersion(fromUrl) ? fromUrl : readStored();
    if (findVersion(fromUrl)) store(fromUrl);
    return findVersion(id);
  }

  function lockLabel(feature) {
    const next = firstVersionWith(feature);
    return next ? `Em versões superiores: entra na ${next.label}` : 'Opcional, com orçamento à parte';
  }

  function tagFeatures() {
    Object.entries(SELECTORS).forEach(([feature, selector]) => {
      document.querySelectorAll(selector).forEach((node) => { node.dataset.versionFeature = feature; });
    });
  }

  function markFeatures(version) {
    document.querySelectorAll('[data-version-feature]').forEach((node) => {
      const feature = node.dataset.versionFeature;
      const isLocked = Boolean(version) && !FEATURES[feature].includes(version.id);
      node.classList.toggle('is-version-locked', isLocked);
      node.querySelector('.version-lock')?.remove();
      if (!isLocked) {
        node.removeAttribute('data-tip');
        return;
      }
      node.dataset.tip = lockLabel(feature);
      const text = FEATURES[feature].length ? 'em versões superiores' : 'opcional';
      const badge = node.matches('a.card') ? text : V.icon('lock');
      node.insertAdjacentHTML('beforeend', `<span class="version-lock" aria-label="${text}">${badge}</span>`);
    });
  }

  function carryVersion(version) {
    document.querySelectorAll('a[href]').forEach((link) => {
      const href = link.getAttribute('href');
      if (!/^[a-z-]+\.html/.test(href)) return;
      const url = new URL(href, location.href);
      if (version) url.searchParams.set(PARAM, version.id);
      else url.searchParams.delete(PARAM);
      link.setAttribute('href', `${url.pathname.split('/').pop()}${url.search}${url.hash}`);
    });
  }

  function apply(version) {
    markFeatures(version);
    carryVersion(version);
    document.documentElement.dataset.version = version?.id ?? 'all';
  }

  function mountSelector(banner) {
    const options = VERSIONS.map((version) => `<option value="${version.id}">${version.label}</option>`).join('');
    banner.insertAdjacentHTML('beforeend', `<label class="version-picker"><span>Você está vendo:</span><select aria-label="Versão"><option value="">Todas as telas</option>${options}</select></label><a class="version-hub" href="versoes.html">Comparar versões</a>`);
    const select = banner.querySelector('.version-picker select');
    select.value = currentVersion()?.id ?? '';
    select.addEventListener('change', () => {
      store(select.value);
      const url = new URL(location.href);
      if (select.value) url.searchParams.set(PARAM, select.value);
      else url.searchParams.delete(PARAM);
      history.replaceState(null, '', url);
      apply(findVersion(select.value));
    });
  }

  const banner = document.querySelector('.proto-banner');
  tagFeatures();
  if (banner) mountSelector(banner);
  apply(currentVersion());
}(window));
