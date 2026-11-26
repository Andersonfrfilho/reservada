// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { SiteSettings } from '@/api/types';
import { GlyphIcon } from '@/ui/GlyphIcon';
import { Icon } from '@/ui/Icon';
import { SpriteIcon } from '@/ui/SpriteIcon';
import { Tooltip } from '@/ui/Tooltip';

import { buildPreviewPayload, PREVIEW_READY_SOURCE } from './buildPreviewOverrides';
import type { LocationDraft } from './LocationEditor';
import { PreviewDivider } from './preview/PreviewDivider';
import type { PreviewSplit } from './preview/usePreviewSplit';
import { usePreviewPan } from './preview/usePreviewPan';

const DEBOUNCE_MS = 250;
const DESKTOP_WIDTH = 1366;
const MOBILE_WIDTH = 375;
const PREVIEW_SRC = '/?preview=1';
const MIN_ZOOM = 50;
const MAX_ZOOM = 150;
const ZOOM_STEP = 10;
const FOCUSABLE = 'button:not(:disabled), a[href]';

type Device = 'desktop' | 'mobile';
type SitePreviewProps = { settings: SiteSettings; locationDraft: LocationDraft; focus: string | undefined; split: PreviewSplit };

export function SitePreview({ settings, locationDraft, focus, split }: SitePreviewProps): ReactNode {
  const rootRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocusRef = useRef(false);
  const latestRef = useRef({ settings, locationDraft, focus });
  const [device, setDevice] = useState<Device>('desktop');
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stage, setStage] = useState({ width: DESKTOP_WIDTH, height: 600 });
  latestRef.current = { settings, locationDraft, focus };
  const frameWidth = device === 'desktop' ? DESKTOP_WIDTH : MOBILE_WIDTH;
  const fitScale = Math.max(0.1, Math.min(1, stage.width / frameWidth));
  const scale = zoom === 'fit' ? fitScale : zoom / 100;
  const percent = Math.round(scale * 100);
  const frameHeight = Math.max(stage.height / scale, 200);
  const pan = usePreviewPan({ stageRef, frameRef, scale });

  function send(): void {
    const { settings: currentSettings, locationDraft: currentDraft, focus: currentFocus } = latestRef.current;
    frameRef.current?.contentWindow?.postMessage(buildPreviewPayload(currentSettings, currentDraft, currentFocus), window.location.origin);
  }

  function stepZoom(direction: -1 | 1): void {
    const next = Math.round(percent / ZOOM_STEP) * ZOOM_STEP + direction * ZOOM_STEP;
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next)));
  }

  function handleClose(): void {
    setIsFullscreen(false);
    shouldRestoreFocusRef.current = true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (!isFullscreen) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      handleClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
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
    const element = stageRef.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    setStage({ width: element.clientWidth, height: element.clientHeight });
    return () => observer.disconnect();
  }, [isFullscreen, split.isSplit]);

  useEffect(() => {
    if (isFullscreen || !shouldRestoreFocusRef.current) return;
    shouldRestoreFocusRef.current = false;
    openRef.current?.focus();
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { document.body.style.overflow = previous; };
  }, [isFullscreen]);

  return (
    <>
      {isFullscreen ? null : <button type="button" ref={openRef} className="btn btn-secondary site-preview-open" onClick={() => setIsFullscreen(true)}><SpriteIcon name="expand" />Ver prévia</button>}
      {isFullscreen ? <div className="site-preview-scrim" onClick={handleClose} aria-hidden="true" /> : null}
      {split.isSplit && !isFullscreen ? <PreviewDivider ratio={split.ratio} onRatioChange={split.setRatio} /> : null}
      <aside ref={rootRef} className={isFullscreen ? 'site-preview is-expanded' : 'site-preview'} aria-label="Prévia do site" role={isFullscreen ? 'dialog' : undefined} aria-modal={isFullscreen ? true : undefined} onKeyDown={handleKeyDown}>
        <div className="site-preview-bar">
          <h2>Prévia do site</h2>
          <div className="site-preview-toggle" role="group" aria-label="Tamanho da tela">
            <button type="button" className={device === 'desktop' ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>Computador</button>
            <button type="button" className={device === 'mobile' ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Celular</button>
          </div>
        </div>
        <div className="site-preview-tools">
          <div className="site-preview-zoom" role="group" aria-label="Zoom da prévia">
            <Tooltip text="Diminuir zoom"><button type="button" className="icon-btn site-preview-icon" aria-label="Diminuir zoom" disabled={percent <= MIN_ZOOM} onClick={() => stepZoom(-1)}><SpriteIcon name="minus" /></button></Tooltip>
            <output className="site-preview-percent" aria-live="polite">{percent}%</output>
            <Tooltip text="Aumentar zoom"><button type="button" className="icon-btn site-preview-icon" aria-label="Aumentar zoom" disabled={percent >= MAX_ZOOM} onClick={() => stepZoom(1)}><Icon name="plus" /></button></Tooltip>
            <button type="button" className="btn btn-secondary btn-small" aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}>Ajustar</button>
            <Tooltip text="Arrastar a prévia para os lados (ou Shift + roda do mouse)"><button type="button" className={pan.isHandOn ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={pan.isHandOn} onClick={pan.toggleHand}><GlyphIcon name="hand" />Mão</button></Tooltip>
          </div>
          {isFullscreen ? (
            <button type="button" ref={closeRef} className="btn btn-secondary btn-small" onClick={handleClose}><Icon name="close" />Fechar</button>
          ) : (
            <Tooltip text={split.isSplit ? 'Voltar ao tamanho normal' : 'Formulário e prévia lado a lado'}>
              <button type="button" className="btn btn-secondary btn-small site-preview-expand" aria-pressed={split.isSplit} onClick={split.toggle}>
                {split.isSplit ? <GlyphIcon name="split" /> : <SpriteIcon name="expand" />}{split.isSplit ? 'Restaurar' : 'Expandir'}
              </button>
            </Tooltip>
          )}
        </div>
        <div className="site-preview-stage" ref={stageRef}>
          <div className="site-preview-sizer" style={{ width: frameWidth * scale, height: frameHeight * scale }}>
            <iframe ref={frameRef} className="site-preview-frame" title="Prévia do site" src={PREVIEW_SRC}
              style={{ width: frameWidth, height: frameHeight, transform: `scale(${scale})` }} />
            {pan.isHandOn ? <div className={pan.isPanning ? 'site-preview-pan is-panning' : 'site-preview-pan'} aria-hidden="true" {...pan.overlayHandlers} /> : null}
          </div>
        </div>
        <a className="btn btn-secondary btn-small" href="/" target="_blank" rel="noopener noreferrer"><Icon name="arrow-right" />Abrir o site em nova aba</a>
      </aside>
    </>
  );
}
