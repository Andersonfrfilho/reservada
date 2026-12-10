// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Announcement } from '@/api/types';

import { joinSiteAddress, type PublicSiteAddress } from '../usePublicSiteAddress';

import { AVISO_PREVIEW_MESSAGE_SOURCE, AVISO_PREVIEW_READY_SOURCE, toPreviewAnnouncement } from './announcementPreviewDocument';

import './announcementPreview.css';

const DEBOUNCE_MS = 250;
const DEVICES = { desktop: { label: 'Computador', width: 1280, height: 640 }, mobile: { label: 'Celular', width: 375, height: 640 } } as const;
type Device = keyof typeof DEVICES;

type AnnouncementPreviewProps = { readonly announcement: Announcement; readonly siteAddress: PublicSiteAddress };

// Live preview of the notice over a neutral page of the site's own host: the real aviso.js runs in the frame and gets the draft by postMessage (only between the site's and the panel's origins).
export function AnnouncementPreview({ announcement, siteAddress }: AnnouncementPreviewProps): ReactNode {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef(announcement);
  const [device, setDevice] = useState<Device>('desktop');
  const [stageWidth, setStageWidth] = useState<number>(DEVICES.desktop.width);
  latestRef.current = announcement;
  const { width, height } = DEVICES[device];
  const scale = Math.min(1, stageWidth / width);
  const frameSource = joinSiteAddress(siteAddress, '/aviso-preview.html');
  const siteOriginRef = useRef(siteAddress.origin);
  siteOriginRef.current = siteAddress.origin;
  const draft = toPreviewAnnouncement(announcement);

  function send(): void {
    frameRef.current?.contentWindow?.postMessage({ source: AVISO_PREVIEW_MESSAGE_SOURCE, announcement: toPreviewAnnouncement(latestRef.current) }, siteOriginRef.current);
  }

  useEffect(() => {
    const timer = window.setTimeout(send, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [announcement]);

  useEffect(() => {
    function handleReady(event: MessageEvent): void {
      const data: unknown = event.data;
      if (event.origin !== siteOriginRef.current || event.source !== frameRef.current?.contentWindow) return;
      if (typeof data === 'object' && data !== null && (data as { source?: unknown }).source === AVISO_PREVIEW_READY_SOURCE) send();
    }
    window.addEventListener('message', handleReady);
    return () => window.removeEventListener('message', handleReady);
  }, []);

  useEffect(() => {
    const element = stageRef.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => setStageWidth(element.clientWidth));
    observer.observe(element);
    setStageWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="aviso-preview">
      <div className="aviso-preview-bar">
        <h3>Como fica no site atual</h3>
        <div className="aviso-preview-toggle" role="group" aria-label="Tamanho da tela">
          {(Object.keys(DEVICES) as Device[]).map((key) => (
            <button key={key} type="button" className={device === key ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small'} aria-pressed={device === key} onClick={() => setDevice(key)}>{DEVICES[key].label}</button>
          ))}
        </div>
      </div>
      {draft === null ? <p className="aviso-preview-status" role="status">Aviso desligado ou sem título: nada aparece no site. Ligue o aviso acima para ver como fica.</p> : null}
      <div className="aviso-preview-stage" ref={stageRef}>
        <div className="aviso-preview-sizer" style={{ width: width * scale, height: height * scale }}>
          {siteAddress.isLoaded ? <iframe ref={frameRef} className="aviso-preview-frame" title="Prévia do aviso no site atual" src={frameSource}
            style={{ width, height, transform: `scale(${scale})` }} /> : null}
        </div>
      </div>
    </div>
  );
}
