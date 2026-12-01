// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type RefObject } from 'react';

const PANE_SELECTOR = '.cv-workspace-pane';
// The summary and the messages arrive after the pane opens; the end is taken again while they settle.
const SETTLE_DELAYS_MS = [0, 400, 1200] as const;

function scrollPaneToEnd(anchor: HTMLElement | null): void {
  const pane = anchor?.closest(PANE_SELECTOR);
  if (pane && pane.scrollHeight > pane.clientHeight) pane.scrollTop = pane.scrollHeight;
}

// On short screens the conversation pane scrolls as a whole: opening a conversation shows its end (latest messages and the reply field).
export function usePaneScrollToEnd(conversationId: string): RefObject<HTMLSpanElement | null> {
  const anchor = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const timers = SETTLE_DELAYS_MS.map((delay) => setTimeout(() => scrollPaneToEnd(anchor.current), delay));
    return () => timers.forEach(clearTimeout);
  }, [conversationId]);
  return anchor;
}
