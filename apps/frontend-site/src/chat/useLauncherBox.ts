// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type RefObject } from 'react';

export type LauncherBox = {
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly isOpen: boolean;
  readonly isActive: boolean;
};

// Where the chat's own button is on screen, whether the chat is open, and whether the pointer or the keyboard is on it.
// The button lives in the SDK's (open) shadow root, so the site can only follow it from outside; the figure that peeks
// over it is drawn by the site at this box.
export function useLauncherBox(hostRef: RefObject<HTMLElement | null>): LauncherBox | undefined {
  const [box, setBox] = useState<LauncherBox | undefined>(undefined);

  useEffect(() => {
    let launcher: HTMLElement | null = null;
    let isHovered = false;
    let isFocused = false;
    let frame = 0;
    const cleanups: Array<() => void> = [];

    const measure = (): void => {
      if (!launcher) return;
      const rect = launcher.getBoundingClientRect();
      const isOpen = launcher.hidden;
      setBox(isOpen || rect.width === 0
        ? { right: 0, bottom: 0, width: 0, height: 0, isOpen: true, isActive: false }
        : {
          right: window.innerWidth - rect.right,
          bottom: window.innerHeight - rect.bottom,
          width: rect.width,
          height: rect.height,
          isOpen: false,
          isActive: isHovered || isFocused,
        });
    };

    const attach = (found: HTMLElement): void => {
      launcher = found;
      const on = (type: string, handler: () => void): void => {
        found.addEventListener(type, handler);
        cleanups.push(() => found.removeEventListener(type, handler));
      };
      on('pointerenter', () => { isHovered = true; measure(); });
      on('pointerleave', () => { isHovered = false; measure(); });
      on('focus', () => { isFocused = found.matches(':focus-visible'); measure(); });
      on('blur', () => { isFocused = false; measure(); });
      const resize = new ResizeObserver(measure);
      resize.observe(found);
      const hidden = new MutationObserver(measure);
      hidden.observe(found, { attributes: true, attributeFilter: ['hidden'] });
      window.addEventListener('resize', measure);
      cleanups.push(() => { resize.disconnect(); hidden.disconnect(); window.removeEventListener('resize', measure); });
      measure();
    };

    const find = (): void => {
      const found = hostRef.current?.shadowRoot?.querySelector<HTMLElement>('.launcher');
      if (found) attach(found);
      else frame = requestAnimationFrame(find);
    };
    find();

    return () => {
      cancelAnimationFrame(frame);
      for (const cleanup of cleanups) cleanup();
    };
  }, [hostRef]);

  return box;
}
