// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

const STICKY_OFFSET_PX = 140;

// The section whose heading last crossed the sticky bar, so the matching tab stays highlighted while the guest scrolls.
export function useActiveSection(anchors: readonly string[]): string | undefined {
  const [active, setActive] = useState<string | undefined>(anchors[0]);
  const key = anchors.join('|');
  useEffect(() => {
    function update(): void {
      const passed = anchors.filter((anchor) => (document.getElementById(anchor)?.getBoundingClientRect().top ?? Infinity) <= STICKY_OFFSET_PX);
      setActive(passed.at(-1) ?? anchors[0]);
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
    // `key` stands for the anchors list
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}
