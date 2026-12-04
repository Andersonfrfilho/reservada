// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type RefObject } from 'react';

// Host-side adjustments to the chat widget's open shadow root (SDK 0.2.0; custom properties of the page cross the boundary).
//
// Avatar: the SDK draws the image straight over the launcher gradient and only accepts http(s) or relative URLs (no data:),
// so a cut-out figure let the gradient show between hat, face and neck. The image goes in a circle with the page surface behind it.
//
// Options: the quick replies are a flex child that grows with their number (nine in the main menu) and squeezed the conversation
// to a sliver, hiding the end of the last message. They get their own scrolling area, capped at a share of the panel, and the
// conversation keeps the end in view when its height changes.
const WIDGET_CSS = `.mascot img {
  object-fit: cover;
  object-position: 50% 0;
  border-radius: 50%;
  background: var(--surface, var(--cream, #fff));
}
.transcript { min-height: 96px; }
.options {
  flex: none;
  max-height: 36%;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-top: 10px;
  border-top: 1px solid var(--ada-border, rgba(0, 0, 0, 0.08));
}`;

const NEAR_END_PIXELS = 48;

function keepEndInView(transcript: HTMLElement): () => void {
  let isAtEnd = true;
  const onScroll = (): void => { isAtEnd = transcript.scrollHeight - transcript.clientHeight - transcript.scrollTop <= NEAR_END_PIXELS; };
  const observer = new ResizeObserver(() => { if (isAtEnd) transcript.scrollTop = transcript.scrollHeight; });
  transcript.addEventListener('scroll', onScroll, { passive: true });
  observer.observe(transcript);
  return () => { transcript.removeEventListener('scroll', onScroll); observer.disconnect(); };
}

export function useWidgetShadowTweaks(hostRef: RefObject<HTMLElement | null>, isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    let frame = 0;
    let sheet: CSSStyleSheet | undefined;
    let root: ShadowRoot | undefined;
    let stopKeeping: (() => void) | undefined;
    const attach = (): void => {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (!shadowRoot) { frame = requestAnimationFrame(attach); return; }
      root = shadowRoot;
      sheet = new CSSStyleSheet();
      sheet.replaceSync(WIDGET_CSS);
      shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, sheet];
      const transcript = shadowRoot.querySelector<HTMLElement>('.transcript');
      if (transcript) stopKeeping = keepEndInView(transcript);
    };
    attach();
    return () => {
      cancelAnimationFrame(frame);
      stopKeeping?.();
      if (root && sheet) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((item) => item !== sheet);
    };
  }, [hostRef, isActive]);
}
