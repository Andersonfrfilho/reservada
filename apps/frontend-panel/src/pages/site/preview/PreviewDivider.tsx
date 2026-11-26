// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import { GlyphIcon } from '@/ui/GlyphIcon';

import { ratioFromPointer, SPLIT_DEFAULT_RATIO, SPLIT_KEYBOARD_STEP, SPLIT_MAXIMUM_RATIO, SPLIT_MINIMUM_RATIO } from './previewSplit';

type PreviewDividerProps = { readonly ratio: number; readonly onRatioChange: (ratio: number) => void };

// Vertical separator between the form and the preview: drag (mouse, touch, pen), arrow keys, Home/End, double click to centre.
export function PreviewDivider({ ratio, onRatioChange }: PreviewDividerProps): ReactNode {
  const [isDragging, setIsDragging] = useState(false);

  function handlePointerDown(event: PointerEvent<HTMLElement>): void {
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>): void {
    if (!isDragging) return;
    const grid = event.currentTarget.parentElement?.getBoundingClientRect();
    if (grid === undefined) return;
    onRatioChange(ratioFromPointer({ pointerX: event.clientX, gridLeft: grid.left, gridWidth: grid.width }));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    const targets: Record<string, number> = {
      ArrowLeft: ratio - SPLIT_KEYBOARD_STEP, ArrowRight: ratio + SPLIT_KEYBOARD_STEP, Home: SPLIT_MINIMUM_RATIO, End: SPLIT_MAXIMUM_RATIO,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onRatioChange(target);
  }

  return (
    <div className={isDragging ? 'site-split-divider is-dragging' : 'site-split-divider'} role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label="Largura do formulário e da prévia" aria-valuemin={SPLIT_MINIMUM_RATIO} aria-valuemax={SPLIT_MAXIMUM_RATIO} aria-valuenow={Math.round(ratio)}
      onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={() => setIsDragging(false)} onPointerCancel={() => setIsDragging(false)}
      onKeyDown={handleKeyDown} onDoubleClick={() => onRatioChange(SPLIT_DEFAULT_RATIO)}>
      <GlyphIcon name="grip" />
    </div>
  );
}
