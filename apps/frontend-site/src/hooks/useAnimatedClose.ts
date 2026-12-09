// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState } from 'react';

const EXIT_MS = 220;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Closes a dialog with an exit animation: `close` marks the dialog as closing (the
 * scrim gets `is-closing`, see `styles/showcase/modal-motion.css`) and calls the real
 * `onClose` once the animation ends. With reduced motion it closes at once.
 */
export function useAnimatedClose(onClose: () => void): { readonly close: () => void; readonly isClosing: boolean } {
  const [isClosing, setIsClosing] = useState(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => () => { if (timerRef.current !== undefined) clearTimeout(timerRef.current); }, []);
  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (prefersReducedMotion()) { onCloseRef.current(); return; }
    setIsClosing(true);
    timerRef.current = setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);
  return { close, isClosing };
}
