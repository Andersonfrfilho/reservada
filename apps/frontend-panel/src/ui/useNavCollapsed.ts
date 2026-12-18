// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useState } from 'react';

const STORAGE_KEY = 'reservada.panel.sidebar.collapsed';

function readStored(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

// Desktop only: hides the whole side menu to give the page the full width. The choice is per device (no personal data).
export function useNavCollapsed(): { readonly isCollapsed: boolean; readonly toggle: () => void } {
  const [isCollapsed, setIsCollapsed] = useState(readStored);
  const toggle = useCallback(() => {
    setIsCollapsed((previous) => {
      const next = !previous;
      try { window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0'); } catch { /* private mode: keeps the choice for this visit only */ }
      return next;
    });
  }, []);
  return { isCollapsed, toggle };
}
