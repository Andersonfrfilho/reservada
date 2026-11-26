// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { SiteSettings } from '@/api/types';
import { Icon } from '@/ui/Icon';

import { buildPreviewPayload, PREVIEW_READY_SOURCE } from './buildPreviewOverrides';
import type { LocationDraft } from './LocationEditor';

const DEBOUNCE_MS = 250;
const DESKTOP_WIDTH = 1366;
const MOBILE_WIDTH = 375;
const FRAME_HEIGHT = 900;
const PREVIEW_SRC = '/?preview=1';

type Device = 'desktop' | 'mobile';
type SitePreviewProps = { settings: SiteSettings; locationDraft: LocationDraft; focus: string | undefined };

export function SitePreview({ settings, locationDraft, focus }: SitePreviewProps): ReactNode {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef({ settings, locationDraft, focus });
  const [device, setDevice] = useState<Device>('desktop');
  const [stageWidth, setStageWidth] = useState(DESKTOP_WIDTH);
  latestRef.current = { settings, locationDraft, focus };
  const frameWidth = device === 'desktop' ? DESKTOP_WIDTH : MOBILE_WIDTH;
  const scale = Math.min(1, stageWidth / frameWidth);

  function send(): void {
    const { settings: currentSettings, locationDraft: currentDraft, focus: currentFocus } = latestRef.current;
    frameRef.current?.contentWindow?.postMessage(buildPreviewPayload(currentSettings, currentDraft, currentFocus), window.location.origin);
  }

  useEffect(() => {
    const timer = window.setTimeout(send, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [settings, locationDraft, focus]);

  useEffect(() => {
    function handleReady(event: MessageEvent): void {
      const data: unknown = event.data;
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (typeof data === 'object' && data !== null && (data as { source?: unknown }).source === PREVIEW_READY_SOURCE) send();
    }
    window.addEventListener('message', handleReady);
    return () => window.removeEventListener('message', handleReady);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return undefined;
    const observer = new ResizeObserver(() => setStageWidth(stage.clientWidth));
    observer.observe(stage);
    setStageWidth(stage.clientWidth);
    return () => observer.disconnect();
  }, []);

  return (
    <aside className="site-preview" aria-label="Prévia do site">
      <div className="site-preview-bar">
        <h2>Prévia do site</h2>
        <div className="site-preview-toggle" role="group" aria-label="Tamanho da tela">
          <button type="button" className={device === 'desktop' ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>Computador</button>
          <button type="button" className={device === 'mobile' ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Celular</button>
        </div>
      </div>
      <div className="site-preview-stage" ref={stageRef} style={{ height: FRAME_HEIGHT * scale }}>
        <iframe ref={frameRef} className="site-preview-frame" title="Prévia do site" src={PREVIEW_SRC}
          style={{ width: frameWidth, height: FRAME_HEIGHT, transform: `scale(${scale})`, left: (stageWidth - frameWidth * scale) / 2 }} />
      </div>
      <a className="btn btn-secondary btn-small" href="/" target="_blank" rel="noopener noreferrer"><Icon name="arrow-right" />Abrir o site em nova aba</a>
    </aside>
  );
}
