// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Kept free of React so the standalone aviso.js bundle can use it without pulling the framework in.
export function isPreviewMode(): boolean {
  return new URLSearchParams(window.location.search).get('preview') === '1' && window.parent !== window;
}
