// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSyncExternalStore, type ReactNode } from 'react';

import { Icon } from '../showcase/components/Icon';
import '../styles/color-mode.css';
import { getColorModeState, setColorMode, subscribeToScheme } from '../lib/applyTheme';

// Only drawn when the company set a night palette; the choice stays in this browser (localStorage), nothing is sent anywhere.
export function ColorModeToggle(): ReactNode {
  const state = useSyncExternalStore(subscribeToScheme, getColorModeState);
  if (state === 'unavailable') return null;
  const isDark = state === 'dark';
  return (
    <button type="button" className="icon-button color-mode-toggle" aria-pressed={isDark} aria-label="Tema escuro" data-tip={isDark ? 'Voltar ao tema claro' : 'Usar o tema escuro'}
      onClick={() => setColorMode(isDark ? 'light' : 'dark')}>
      <Icon name={isDark ? 'sun' : 'moon'} />
    </button>
  );
}
