// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { GlyphIcon } from '@/ui/GlyphIcon';
import { Icon } from '@/ui/Icon';
import { SpriteIcon } from '@/ui/SpriteIcon';
import { computePreviewScale, MAX_ZOOM, MIN_ZOOM, PREVIEW_DEVICES, stepPreviewZoom, usePreviewPan, useSitePreviewChannel, type PreviewDevice, type PreviewZoom } from '@adatechnology/site-preview-ui';
import { Tooltip } from '@/ui/Tooltip';

import { PreviewDivider } from './preview/PreviewDivider';
import { joinSiteAddress, usePublicSiteAddress } from './usePublicSiteAddress';
import type { PreviewSplit } from './preview/usePreviewSplit';

const PREVIEW_PATH = '/?preview=1';
const STORAGE_KEY = 'site-page';
const FOCUSABLE = 'button:not(:disabled), a[href]';
const DEVICES: readonly { readonly id: PreviewDevice; readonly label: string }[] = [
  { id: 'desktop', label: 'Computador' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'mobile', label: 'Celular' },
];

type SitePreviewProps = { payload: Record<string, unknown>; focus: string | undefined; refreshKey: number; split: PreviewSplit };

export function SitePreview({ payload, focus, refreshKey, split }: SitePreviewProps): ReactNode {
  const rootRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocusRef = useRef(false);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [zoom, setZoom] = useState<PreviewZoom>('fit');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stage, setStage] = useState<{ width: number; height: number }>({ width: PREVIEW_DEVICES.desktop.width, height: 600 });
  const frameWidth = PREVIEW_DEVICES[device].width;
  const scale = computePreviewScale({ zoom, device, stageWidth: stage.width });
  const percent = Math.round(scale * 100);
  const frameHeight = Math.max(stage.height / scale, 200);
  const pan = usePreviewPan({ stageRef, frameRef, scale });
  // The site and the panel live on different hosts: the frame points at the site and talks only to its origin.
  const siteAddress = usePublicSiteAddress();
  useSitePreviewChannel({ frameRef, payload, focus, refreshKey, storageKey: STORAGE_KEY, frameOrigin: siteAddress.origin });

  function stepZoom(direction: -1 | 1): void {
    setZoom(stepPreviewZoom(percent, direction));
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
            {DEVICES.map((entry) => (
              <button key={entry.id} type="button" className={device === entry.id ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === entry.id} onClick={() => setDevice(entry.id)}>{entry.label}</button>
            ))}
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
            {siteAddress.isLoaded ? <iframe ref={frameRef} className="site-preview-frame" title="Prévia do site" src={joinSiteAddress(siteAddress, PREVIEW_PATH)}
              style={{ width: frameWidth, height: frameHeight, transform: `scale(${scale})` }} /> : null}
            {pan.isHandOn ? <div className={pan.isPanning ? 'site-preview-pan is-panning' : 'site-preview-pan'} aria-hidden="true" {...pan.overlayHandlers} /> : null}
          </div>
        </div>
        <a className="btn btn-secondary btn-small" href={joinSiteAddress(siteAddress, '/')} target="_blank" rel="noopener noreferrer"><Icon name="arrow-right" />Abrir o site em nova aba</a>
      </aside>
    </>
  );
}
