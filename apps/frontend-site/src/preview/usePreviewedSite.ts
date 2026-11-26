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
  for (const element of elementsOf(field)) {
    element.classList.remove(FLASH_CLASS);
    void element.offsetWidth;
    element.classList.add(FLASH_CLASS);
    window.setTimeout(() => element.classList.remove(FLASH_CLASS), FLASH_MS);
  }
}

const FIELD_OF_KEY: Record<string, string> = { cityLabel: 'place', regionLabel: 'place' };
const ACTIVE_CLASS = 'preview-active';

function elementsOf(field: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`[data-preview-field="${field}"]`)];
}

function setActive(field: string | undefined): void {
  for (const element of document.querySelectorAll<HTMLElement>(`.${ACTIVE_CLASS}`)) element.classList.remove(ACTIVE_CLASS);
  if (field !== undefined) for (const element of elementsOf(field)) element.classList.add(ACTIVE_CLASS);
}

type Signal = { readonly field: string; readonly id: number };

// Outside the panel's iframe (?preview=1 and framed, same origin) this does nothing: no listener, no override, nothing persisted.
export function usePreviewedSite(site: SiteData | undefined): SiteData | undefined {
  const [message, setMessage] = useState<PreviewMessage | undefined>(undefined);
  const [pulse, setPulse] = useState<Signal | undefined>(undefined);
  const [reveal, setReveal] = useState<Signal | undefined>(undefined);
  const isActive = useMemo(isPreviewMode, []);

  useEffect(() => {
    if (!isActive) return undefined;
    let previous: Record<string, string> = {};
    let previousFocus: string | undefined;
    function handleMessage(event: MessageEvent): void {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const parsed = parsePreviewMessage(event.data);
      if (parsed === undefined) return;
      const serialized = Object.fromEntries(Object.entries(parsed.overrides).map(([key, value]) => [key, JSON.stringify(value)]));
      const changedKey = Object.keys(serialized).find((key) => key in previous && previous[key] !== serialized[key]);
      previous = serialized;
      setMessage(parsed);
      const id = Date.now();
      const changedField = changedKey === undefined ? undefined : (FIELD_OF_KEY[changedKey] ?? changedKey);
      if (changedField !== undefined) setPulse({ field: changedField, id });
      const target = parsed.focus !== previousFocus ? parsed.focus : changedField;
      previousFocus = parsed.focus;
      if (target !== undefined) setReveal({ field: target, id });
    }
    window.addEventListener('message', handleMessage);
    window.parent.postMessage({ source: PREVIEW_READY_SOURCE }, window.location.origin);
    return () => window.removeEventListener('message', handleMessage);
  }, [isActive]);

  const focusField = message?.focus;
  useEffect(() => {
    if (!isActive) return undefined;
    const frame = window.requestAnimationFrame(() => setActive(focusField));
    return () => window.cancelAnimationFrame(frame);
  }, [isActive, focusField, site, message]);

  useEffect(() => {
    if (pulse === undefined) return undefined;
    const frame = window.requestAnimationFrame(() => flash(pulse.field));
    return () => window.cancelAnimationFrame(frame);
  }, [pulse]);

  useEffect(() => {
    if (reveal === undefined) return undefined;
    const frame = window.requestAnimationFrame(() => elementsOf(reveal.field)[0]?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    return () => window.cancelAnimationFrame(frame);
  }, [reveal]);

  return useMemo(() => {
    if (!isActive || site === undefined || message === undefined) return site;
    const { overrides, focus } = message;
    // The announcement is a full-screen modal: it only shows while one of its fields is being edited.
    const announcement = focus === 'announcement' && overrides.announcement !== undefined ? overrides.announcement : null;
    return { ...site, ...overrides, announcement, location: overrides.location === undefined ? site.location : overrides.location };
  }, [isActive, site, message]);
}
