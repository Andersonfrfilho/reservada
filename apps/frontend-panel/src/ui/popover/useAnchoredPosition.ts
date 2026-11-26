// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useLayoutEffect, type RefObject } from 'react';

type AnchoredPositionParams = {
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly isOpen: boolean;
  // false leaves the panel to its own CSS (the date pickers become a bottom sheet on narrow screens).
  readonly isEnabled?: boolean;
  // true sets the panel's min-width to the trigger's width.
  readonly shouldMatchWidth?: boolean;
  readonly maxHeight?: number;
};

const VIEWPORT_MARGIN = 8;
const ANCHOR_GAP = 6;
const MIN_USABLE_HEIGHT = 140;
const POSITION_PROPERTIES = ['position', 'top', 'left', 'minWidth', 'maxWidth', 'maxHeight', 'overflowY'] as const;

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

// Fixed placement from the trigger's rect: left-aligned, shifted to the right edge when it would overflow, flipped above when there is no room below.
function place(anchor: HTMLElement, panel: HTMLElement, shouldMatchWidth: boolean, heightCap: number): void {
  const anchorRect = anchor.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;
  const savedScroll = panel.scrollTop;
  panel.style.position = 'fixed';
  panel.style.left = '0px';
  panel.style.top = '0px';
  panel.style.maxHeight = 'none';
  panel.style.overflowY = '';
  panel.style.maxWidth = `${viewportWidth - VIEWPORT_MARGIN * 2}px`;
  panel.style.minWidth = shouldMatchWidth ? `${Math.min(anchorRect.width, viewportWidth - VIEWPORT_MARGIN * 2)}px` : '';
  const width = panel.offsetWidth;
  const naturalHeight = Math.min(panel.offsetHeight, heightCap);
  const spaceBelow = viewportHeight - anchorRect.bottom - ANCHOR_GAP - VIEWPORT_MARGIN;
  const spaceAbove = anchorRect.top - ANCHOR_GAP - VIEWPORT_MARGIN;
  const isAbove = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
  const height = Math.min(naturalHeight, Math.max(isAbove ? spaceAbove : spaceBelow, Math.min(MIN_USABLE_HEIGHT, naturalHeight)));
  const alignedLeft = anchorRect.left + width > viewportWidth - VIEWPORT_MARGIN ? anchorRect.right - width : anchorRect.left;
  panel.style.left = `${clamp(alignedLeft, VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN - width)}px`;
  panel.style.top = `${isAbove ? anchorRect.top - ANCHOR_GAP - height : anchorRect.bottom + ANCHOR_GAP}px`;
  panel.style.maxHeight = `${height}px`;
  if (height < panel.scrollHeight) panel.style.overflowY = 'auto';
  panel.scrollTop = savedScroll;
}

function clearPlacement(panel: HTMLElement): void {
  for (const property of POSITION_PROPERTIES) panel.style[property] = '';
}

// Positions a portaled panel against its trigger and keeps it there on scroll, resize and content changes.
export function useAnchoredPosition({ anchorRef, panelRef, isOpen, isEnabled = true, shouldMatchWidth = true, maxHeight = 360 }: AnchoredPositionParams): void {
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!isOpen || anchor === null || panel === null) return undefined;
    if (!isEnabled) {
      clearPlacement(panel);
      return undefined;
    }
    const reposition = (): void => place(anchor, panel, shouldMatchWidth, maxHeight);
    const handleScroll = (event: Event): void => {
      if (!(event.target instanceof Node && panel.contains(event.target))) reposition();
    };
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(panel);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [anchorRef, panelRef, isOpen, isEnabled, shouldMatchWidth, maxHeight]);
}
