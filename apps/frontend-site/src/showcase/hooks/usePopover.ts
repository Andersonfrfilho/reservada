// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useState, type RefObject } from 'react';

export type PopoverState = { readonly isOpen: boolean; readonly toggle: () => void; readonly open: () => void; readonly close: () => void };

// Closes on Escape and on a press outside the field (and its portaled panel), like the prototype's pickers.
export function usePopover(rootRef: RefObject<HTMLElement | null>, panelRef?: RefObject<HTMLElement | null>): PopoverState {
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  const open = useCallback(() => setIsOpen(true), []);
  const toggle = useCallback(() => setIsOpen((current) => !current), []);
  useEffect(() => {
    if (!isOpen) return undefined;
    function handlePointerDown(event: MouseEvent): void {
      const target = event.target as Node;
      const isInside = rootRef.current?.contains(target) === true || panelRef?.current?.contains(target) === true;
      if (rootRef.current !== null && !isInside) setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, rootRef, panelRef]);
  return { isOpen, toggle, open, close };
}
