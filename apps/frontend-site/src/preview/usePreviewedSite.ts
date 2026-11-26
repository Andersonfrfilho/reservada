// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState } from 'react';

import type { SiteData } from '../api/types';
import { PREVIEW_READY_SOURCE, parsePreviewMessage, type PreviewMessage } from './previewMessage';
import './preview.css';

const FLASH_CLASS = 'preview-flash';
const FLASH_MS = 1000;

export function isPreviewMode(): boolean {
  return new URLSearchParams(window.location.search).get('preview') === '1' && window.parent !== window;
}

function flash(field: string): void {
  const [first, ...rest] = document.querySelectorAll<HTMLElement>(`[data-preview-field="${field}"]`);
  if (first === undefined) return;
  for (const element of [first, ...rest]) {
    element.classList.remove(FLASH_CLASS);
    void element.offsetWidth;
    element.classList.add(FLASH_CLASS);
    window.setTimeout(() => element.classList.remove(FLASH_CLASS), FLASH_MS);
  }
  first.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

const FIELD_OF_KEY: Record<string, string> = { cityLabel: 'place', regionLabel: 'place' };

// Outside the panel's iframe (?preview=1 and framed, same origin) this does nothing: no listener, no override, nothing persisted.
export function usePreviewedSite(site: SiteData | undefined): SiteData | undefined {
  const [message, setMessage] = useState<PreviewMessage | undefined>(undefined);
  const [changed, setChanged] = useState<string | undefined>(undefined);
  const isActive = useMemo(isPreviewMode, []);

  useEffect(() => {
    if (!isActive) return undefined;
    let previous: Record<string, string> = {};
    function handleMessage(event: MessageEvent): void {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const parsed = parsePreviewMessage(event.data);
      if (parsed === undefined) return;
      const serialized = Object.fromEntries(Object.entries(parsed.overrides).map(([key, value]) => [key, JSON.stringify(value)]));
      const changedKey = Object.keys(serialized).find((key) => key in previous && previous[key] !== serialized[key]);
      previous = serialized;
      setMessage(parsed);
      const target = parsed.focus ?? (changedKey === undefined ? undefined : (FIELD_OF_KEY[changedKey] ?? changedKey));
      setChanged(target === undefined ? undefined : `${target}|${Date.now()}`);
    }
    window.addEventListener('message', handleMessage);
    window.parent.postMessage({ source: PREVIEW_READY_SOURCE }, window.location.origin);
    return () => window.removeEventListener('message', handleMessage);
  }, [isActive]);

  useEffect(() => {
    if (changed === undefined) return;
    const frame = window.requestAnimationFrame(() => flash(changed.split('|')[0] ?? ''));
    return () => window.cancelAnimationFrame(frame);
  }, [changed]);

  return useMemo(() => {
    if (!isActive || site === undefined || message === undefined) return site;
    const { overrides, focus } = message;
    // The announcement is a full-screen modal: it only shows while one of its fields is being edited.
    const announcement = focus === 'announcement' && overrides.announcement !== undefined ? overrides.announcement : null;
    return { ...site, ...overrides, announcement, location: overrides.location === undefined ? site.location : overrides.location };
  }, [isActive, site, message]);
}
