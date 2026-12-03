// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import './tooltip.css';

type TooltipProps = { readonly text: string; readonly children: ReactNode; readonly isWide?: boolean; readonly isFocusable?: boolean };

const VIEWPORT_MARGIN = 8;
const GAP = 8;

// Short tip: visible on hover and keyboard focus (never the native title); the wrapped button keeps its own aria-label.
export function Tooltip({ text, children, isWide = false, isFocusable = false }: TooltipProps): ReactNode {
  if (isWide) return <WideTooltip text={text} isFocusable={isFocusable}>{children}</WideTooltip>;
  return <span className="tip" data-tip={text}>{children}</span>;
}

type WideTooltipProps = { readonly text: string; readonly children: ReactNode; readonly isFocusable: boolean };

function WideTooltip({ text, children, isFocusable }: WideTooltipProps): ReactNode {
  const identifier = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [host, setHost] = useState<HTMLElement>(document.body);

  const place = useCallback((): void => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    if (trigger === null || popup === null) return;
    const anchor = trigger.getBoundingClientRect();
    const box = popup.getBoundingClientRect();
    const left = Math.min(Math.max(anchor.left + anchor.width / 2 - box.width / 2, VIEWPORT_MARGIN), window.innerWidth - box.width - VIEWPORT_MARGIN);
    const fitsAbove = anchor.top - box.height - GAP >= VIEWPORT_MARGIN;
    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(fitsAbove ? anchor.top - box.height - GAP : anchor.bottom + GAP)}px`;
  }, []);

  useLayoutEffect(() => {
    if (isOpen) place();
  }, [isOpen, text, place]);

  // Scrolling (also the one a focus causes) moves the popup with its trigger instead of closing it.
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [isOpen, place]);

  function handleOpen(): void {
    setHost(triggerRef.current?.closest('dialog') ?? document.body);
    setIsOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') setIsOpen(false);
  }

  return (
    <span ref={triggerRef} className="tip-trigger" tabIndex={isFocusable ? 0 : undefined} aria-describedby={isOpen ? identifier : undefined}
      onMouseEnter={handleOpen} onMouseLeave={() => setIsOpen(false)} onFocus={handleOpen} onBlur={() => setIsOpen(false)} onKeyDown={handleKeyDown}>
      {children}
      {isOpen ? createPortal(<div ref={popupRef} id={identifier} role="tooltip" className="tip-popup">{text}</div>, host) : null}
    </span>
  );
}
