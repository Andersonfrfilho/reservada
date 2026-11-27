// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';

import { readMotionMs } from '@/lib/motion';

export type ChipTone = 'amber' | 'green' | 'red' | 'gray' | 'teal' | 'peach' | 'outline' | 'solid';

export function Chip({ tone, children }: { tone: string; children: ReactNode }): ReactNode {
  const chipRef = useRef<HTMLSpanElement>(null);
  const previousTone = useRef(tone);

  useEffect(() => {
    if (previousTone.current === tone) return;
    previousTone.current = tone;
    const duration = readMotionMs('--motion-base');
    if (duration === 0) return;
    chipRef.current?.animate([{ transform: 'scale(0.85)' }, { transform: 'none' }], { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [tone]);

  return <span ref={chipRef} className={`chip chip-${tone}`}>{children}</span>;
}
