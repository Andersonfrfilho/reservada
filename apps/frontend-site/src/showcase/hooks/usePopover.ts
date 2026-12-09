// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type PopoverState = { readonly isOpen: boolean; readonly toggle: () => void; readonly open: () => void; readonly close: () => void; readonly isClosing: boolean };

const EXIT_MS = 200;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Closes on Escape and on a press outside the field (and its portaled panel), like the prototype's pickers.
export function usePopover(rootRef: RefObject<HTMLElement | null>, panelRef?: RefObject<HTMLElement | null>, options: { readonly animateExit?: boolean } = {}): PopoverState {
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isAnimated = options.animateExit === true;
  useEffect(() => () => { if (timerRef.current !== undefined) clearTimeout(timerRef.current); }, []);
  // With `animateExit` the panel stays mounted for EXIT_MS with `isClosing` true, so the caller can fade it out.
  const close = useCallback(() => {
    if (!isAnimated || prefersReducedMotion()) { setIsOpen(false); return; }
    setIsClosing(true);
    if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { setIsOpen(false); setIsClosing(false); }, EXIT_MS);
  }, [isAnimated]);
  const open = useCallback(() => {
    if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    setIsClosing(false);
    setIsOpen(true);
  }, []);
  const toggle = useCallback(() => { if (isOpen && !isClosing) close(); else open(); }, [isOpen, isClosing, close, open]);
  useEffect(() => {
    if (!isOpen) return undefined;
    function handlePointerDown(event: MouseEvent): void {
      const target = event.target as Node;
      const isInside = rootRef.current?.contains(target) === true || panelRef?.current?.contains(target) === true;
      if (rootRef.current !== null && !isInside) close();
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, rootRef, panelRef, close]);
  return { isOpen, toggle, open, close, isClosing };
}
