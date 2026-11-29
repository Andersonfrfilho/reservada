// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import type { ThemePresetOption } from '../api/types';
import { useSite } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { applyPresetOverlay, setColorMode } from '../lib/applyTheme';
import { readStorage, writeStorage } from '../lib/safeStorage';
import { selectableThemePresets } from '../lib/themePresets';
import '../styles/theme-preset-switcher.css';

const STORAGE_KEY = 'reservada-theme-preset';
const QUERY_KEY = 'tema';

function readRequestedPresetId(): string | undefined {
  const fromQuery = new URLSearchParams(window.location.search).get(QUERY_KEY);
  return fromQuery ?? readStorage(STORAGE_KEY) ?? undefined;
}

function dotStyle(preset: ThemePresetOption): CSSProperties {
  return { '--dot-background': preset.tokens.backgroundColor, '--dot-primary': preset.tokens.primaryColor } as CSSProperties;
}

// Staging-only: lets the company compare palettes on the real site without touching the saved theme. The API never sends presets in production.
export function ThemePresetSwitcher(): ReactNode {
  const state = useSite();
  const presets = state.status === 'ready' ? selectableThemePresets({ environment: state.environment, presets: state.site.themePresets }) : [];
  const [selectedId, setSelectedId] = useState<string | undefined>(readRequestedPresetId);
  const [isOpen, setIsOpen] = useState(false);
  const selected = presets.find((preset) => preset.id === selectedId);

  const isReady = state.status === 'ready';
  // Until the presets arrive nothing is cleared: the palette stored by the previous visit is already on screen.
  useEffect(() => {
    if (!isReady) return undefined;
    applyPresetOverlay(selected?.tokens);
    return () => applyPresetOverlay(undefined);
  }, [isReady, selected]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Escape') setIsOpen(false); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (presets.length === 0) return null;

  function handleSelect(presetId: string | undefined): void {
    setSelectedId(presetId);
    if (presetId !== undefined) setColorMode('dark');
    writeStorage(STORAGE_KEY, presetId ?? '');
  }

  return (
    <div className="theme-switcher" data-testid="theme-preset-switcher">
      {isOpen && (
        <div className="theme-switcher-panel" role="group" aria-label={t('site.themeSwitcher.groupLabel')}>
          <p className="theme-switcher-title">{t('site.themeSwitcher.title')}</p>
          {presets.map((preset) => (
            <button key={preset.id} type="button" className="theme-switcher-option" aria-pressed={preset.id === selected?.id} onClick={() => handleSelect(preset.id)}>
              <span className="theme-switcher-dot" style={dotStyle(preset)} aria-hidden="true" />
              {preset.label}
            </button>
          ))}
          <button type="button" className="theme-switcher-option theme-switcher-reset" aria-pressed={selected === undefined} onClick={() => handleSelect(undefined)}>
            {t('site.themeSwitcher.reset')}
          </button>
        </div>
      )}
      <button type="button" className="theme-switcher-toggle" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {selected ? <span className="theme-switcher-dot" style={dotStyle(selected)} aria-hidden="true" /> : null}
        {t('site.themeSwitcher.toggle')}
      </button>
    </div>
  );
}
