// Runs before the first paint, only when the API asked for it (a night palette exists, or staging with "Testar cores").
(function () {
  try {
    var root = document.documentElement;
    var hasNight = root.dataset.darkPalette === 'true';
    if (root.dataset.themePresets === 'true' && !new URLSearchParams(window.location.search).has('tema')) {
      var stored = JSON.parse(window.localStorage.getItem('reservada-theme-preset-styles') || 'null');
      if (stored && typeof stored.css === 'string' && stored.css !== '') {
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(stored.css);
        document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
        window.__reservadaPreset = { sheet: sheet };
        hasNight = true;
      }
    }
    if (hasNight && window.localStorage.getItem('reservada-color-mode') === 'dark') {
      root.dataset.savedScheme = root.dataset.scheme;
      root.dataset.colorMode = 'dark';
      root.dataset.scheme = 'dark';
    }
  } catch (error) {
    // storage blocked or a corrupt value: the saved theme stays
  }
})();
