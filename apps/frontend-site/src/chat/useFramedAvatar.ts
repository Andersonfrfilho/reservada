// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { coverRect } from './avatarFrame';

const FRAME_SIZE = 128;
const FALLBACK_BACKGROUND = '#ffffff';

function frameBackground(): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue('--surface').trim() || styles.getPropertyValue('--cream').trim() || FALLBACK_BACKGROUND;
}

function drawFramed(image: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_SIZE;
  canvas.height = FRAME_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.beginPath();
  context.arc(FRAME_SIZE / 2, FRAME_SIZE / 2, FRAME_SIZE / 2, 0, Math.PI * 2);
  context.closePath();
  context.clip();
  context.fillStyle = frameBackground();
  context.fillRect(0, 0, FRAME_SIZE, FRAME_SIZE);
  const rect = coverRect({ imageWidth: image.naturalWidth, imageHeight: image.naturalHeight, size: FRAME_SIZE });
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  return canvas.toDataURL('image/png');
}

// The chat SDK draws the avatar straight on its coloured launcher, so a cut-out figure lets the gradient show between
// the hat, the face and the neck. Here the picture is drawn once on a round, solid background in the site's surface
// colour; if that fails (image error), the original address is used as before.
export function useFramedAvatar(source: string | undefined): { readonly src: string | undefined; readonly isReady: boolean } {
  const [framed, setFramed] = useState<{ readonly source: string; readonly src: string } | undefined>(undefined);

  useEffect(() => {
    if (!source) return;
    let isActive = true;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (!isActive) return;
      try {
        setFramed({ source, src: drawFramed(image) });
      } catch {
        setFramed({ source, src: source });
      }
    };
    image.onerror = () => { if (isActive) setFramed({ source, src: source }); };
    image.src = source;
    return () => { isActive = false; };
  }, [source]);

  if (!source) return { src: undefined, isReady: true };
  return framed?.source === source ? { src: framed.src, isReady: true } : { src: undefined, isReady: false };
}
