// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { attachTooltipDismiss } from './tooltipDismiss';
import { placeTooltipPopup } from './tooltipPlacement';

type WideTooltipProps = { readonly text: string; readonly children: ReactNode; readonly isFocusable: boolean };

// The pointer crosses the gap between the trigger and the popup without closing it (WCAG 1.4.13: the tip stays while the pointer is over it).
const HOVER_CLOSE_DELAY_MS = 150;

// Long explanation as a real popup on the page: opens by mouse hover, keyboard focus and a touch tap (a second tap or a tap outside closes it).
export function WideTooltip({ text, children, isFocusable }: WideTooltipProps): ReactNode {
  const identifier = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const [isOpen, setIsOpen] = useState(false);
  const [host, setHost] = useState<HTMLElement>(document.body);

  const place = useCallback((): void => {
    if (triggerRef.current !== null && popupRef.current !== null) placeTooltipPopup(triggerRef.current, popupRef.current);
  }, []);
  const close = useCallback((): void => {
    window.clearTimeout(closeTimer.current);
    setIsOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (isOpen) place();
  }, [isOpen, text, place]);

  // Scrolling (also the one a focus causes) moves the popup with its trigger instead of closing it.
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    const detachDismiss = attachTooltipDismiss({
      target: document, close,
      isInside: (node) => node instanceof Node && (triggerRef.current?.contains(node) === true || popupRef.current?.contains(node) === true),
    });
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      detachDismiss();
    };
  }, [isOpen, place, close]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  function open(): void {
    window.clearTimeout(closeTimer.current);
    setHost(triggerRef.current?.closest('dialog') ?? document.body);
    setIsOpen(true);
  }

  function handlePointerEnter(event: PointerEvent): void {
    if (event.pointerType !== 'touch') open();
  }

  function handlePointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setIsOpen(false), HOVER_CLOSE_DELAY_MS);
  }

  // A tap focuses the trigger too; only keyboard focus opens, so the tap's own click can toggle.
  function handleFocus(event: FocusEvent): void {
    if ((event.target as Element).matches(':focus-visible')) open();
  }

  function handleClick(event: MouseEvent): void {
    if ((event.nativeEvent as globalThis.PointerEvent).pointerType !== 'touch') return;
    if (isOpen) close();
    else open();
  }

  return (
    <span ref={triggerRef} className="tip-trigger" tabIndex={isFocusable ? 0 : undefined} aria-describedby={isOpen ? identifier : undefined}
      onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave} onFocus={handleFocus} onBlur={close} onClick={handleClick}>
      {children}
      {isOpen ? createPortal(<div ref={popupRef} id={identifier} role="tooltip" className="tip-popup">{text}</div>, host) : null}
    </span>
  );
}
