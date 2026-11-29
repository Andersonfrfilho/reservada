// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import {
  FAB_PEEK_AUTO_QUERY, FAB_PEEK_START_DELAY_MILLISECONDS, FAB_PEEK_VISIBLE_MILLISECONDS, REDUCED_MOTION_QUERY,
  markPeekShown, readSessionStorage, shouldSchedulePeek, wasPeekShown,
} from '../../lib/fabPeek';
import { useMediaQuery } from './useMediaQuery';

// True while the figure should be out by itself (touch layouts): ~4 s after first paint, for ~3.5 s, once per browser session.
export function useFabPeekSchedule(params: { readonly hasFigure: boolean; readonly isEnabled: boolean }): boolean {
  const { hasFigure, isEnabled } = params;
  const isAutoLayout = useMediaQuery(FAB_PEEK_AUTO_QUERY);
  const isReducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [isPeeking, setIsPeeking] = useState(false);

  useEffect(() => {
    const storage = readSessionStorage();
    if (!shouldSchedulePeek({ hasFigure, isEnabled, isAutoLayout, isReducedMotion, wasShown: wasPeekShown(storage) })) return undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const showTimer = setTimeout(() => {
      markPeekShown(storage);
      setIsPeeking(true);
      hideTimer = setTimeout(() => setIsPeeking(false), FAB_PEEK_VISIBLE_MILLISECONDS);
    }, FAB_PEEK_START_DELAY_MILLISECONDS);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      setIsPeeking(false);
    };
  }, [hasFigure, isEnabled, isAutoLayout, isReducedMotion]);

  return isPeeking;
}
