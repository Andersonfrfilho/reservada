// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type RefObject } from 'react';

import { t } from '../i18n/messages';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { attachMapCards, MAP_CARD_CSS } from './chatMapCard';
import { attachShortcuts, SHORTCUTS_CSS } from './chatShortcuts';

// Host-side adjustments to the chat widget's open shadow root (SDK 0.2.0; custom properties of the page cross the boundary).
//
// Avatar: the SDK draws the image straight over the launcher gradient and only accepts http(s) or relative URLs (no data:),
// so a cut-out figure let the gradient show between hat, face and neck. The image goes in a circle with the page surface behind it.
//
// Phone: the launcher is only the round avatar (56 px; the button keeps its accessible name), so it covers little of the page.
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
.transcript { min-height: 96px; scroll-padding-bottom: 16px; padding-bottom: 16px; }
.options {
  flex: none;
  max-height: 36%;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-top: 10px;
  border-top: 1px solid var(--ada-border, rgba(0, 0, 0, 0.08));
}
@media (max-width: 640px) {
  .launcher { width: 56px; height: 56px; min-height: 56px; padding: 0; gap: 0; justify-content: center; border-radius: 50%; }
  .launcher > span:not(.mascot):not(.badge) { display: none; }
  .mascot-launcher { width: 46px; height: 46px; }
}
@media (max-height: 560px) {
  .transcript { min-height: 64px; }
  .options { max-height: 28%; }
}`;

const NEAR_END_PIXELS = 48;
const USER_SCROLL_EVENTS = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;

// The conversation stays pinned to its end (the last message fully visible) until the visitor scrolls up on purpose. Only the
// visitor's own gestures can unpin it: scroll events caused by the page (a resize, the SDK redrawing) never do, which is what
// let the options cover the last message before.
function keepEndInView(transcript: HTMLElement, options: HTMLElement | null): () => void {
  let isPinned = true;
  let isUserScrolling = false;
  let frame = 0;
  let late = 0;
  const pin = (): void => {
    cancelAnimationFrame(frame);
    const toEnd = (): void => { if (isPinned) transcript.scrollTop = transcript.scrollHeight; };
    frame = requestAnimationFrame(() => { toEnd(); requestAnimationFrame(toEnd); });
    clearTimeout(late);
    late = window.setTimeout(toEnd, 250);
  };
  const onUser = (): void => { isUserScrolling = true; };
  const onScroll = (): void => {
    if (!isUserScrolling) return;
    isPinned = transcript.scrollHeight - transcript.clientHeight - transcript.scrollTop <= NEAR_END_PIXELS;
    isUserScrolling = false;
  };
  const resizes = new ResizeObserver(pin);
  const changes = new MutationObserver(pin);
  resizes.observe(transcript);
  if (options) resizes.observe(options);
  changes.observe(transcript, { childList: true, subtree: true, characterData: true });
  if (options) changes.observe(options, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  for (const name of USER_SCROLL_EVENTS) transcript.addEventListener(name, onUser, { passive: true });
  transcript.addEventListener('scroll', onScroll, { passive: true });
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', pin);
  transcript.addEventListener('load', pin, true);
  pin();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(late);
    viewport?.removeEventListener('resize', pin);
    transcript.removeEventListener('load', pin, true);
    for (const name of USER_SCROLL_EVENTS) transcript.removeEventListener(name, onUser);
    transcript.removeEventListener('scroll', onScroll);
    resizes.disconnect();
    changes.disconnect();
  };
}

export function useWidgetShadowTweaks(hostRef: RefObject<HTMLElement | null>, isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    let frame = 0;
    let sheet: CSSStyleSheet | undefined;
    let root: ShadowRoot | undefined;
    let stopKeeping: (() => void) | undefined;
    let stopShortcuts: (() => void) | undefined;
    let stopMapCards: (() => void) | undefined;
    const attach = (): void => {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (!shadowRoot) { frame = requestAnimationFrame(attach); return; }
      root = shadowRoot;
      sheet = new CSSStyleSheet();
      sheet.replaceSync(`${WIDGET_CSS}\n${SHORTCUTS_CSS}\n${MAP_CARD_CSS}`);
      shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, sheet];
      const transcript = shadowRoot.querySelector<HTMLElement>('.transcript');
      stopShortcuts = attachShortcuts(shadowRoot, t('site.chat.shortcuts'));
      stopMapCards = attachMapCards(shadowRoot, { locale: CURRENT_LOCALE, open: t('site.chat.map.open'), title: t('site.chat.map.title') });
      if (transcript) stopKeeping = keepEndInView(transcript, shadowRoot.querySelector<HTMLElement>('.options'));
    };
    attach();
    return () => {
      cancelAnimationFrame(frame);
      stopKeeping?.();
      stopShortcuts?.();
      stopMapCards?.();
      if (root && sheet) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((item) => item !== sheet);
    };
  }, [hostRef, isActive]);
}
