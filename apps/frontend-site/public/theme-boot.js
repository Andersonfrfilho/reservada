// Staging only: applies the palette chosen in "Testar cores" before the first paint (the API leaves this script out in production).
(function () {
  try {
    if (new URLSearchParams(window.location.search).has('tema')) return;
    var stored = JSON.parse(window.localStorage.getItem('reservada-theme-preset-styles') || 'null');
    if (!stored || typeof stored.css !== 'string' || stored.css === '') return;
    var root = document.documentElement;
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(stored.css);
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
    window.__reservadaPreset = { sheet: sheet, isDark: stored.isDark === true, isSavedThemeDark: root.dataset.scheme === 'dark' };
    root.dataset.scheme = stored.isDark === true ? 'dark' : 'light';
  } catch (error) {
    // storage blocked or a corrupt value: the saved theme stays
  }
})();
