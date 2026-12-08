// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';

import { useFocusTrap } from '../hooks/useFocusTrap';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { DateRangePicker } from '../showcase/components/DateRangePicker';
import type { DateRange } from '../showcase/hooks/dateRange.types';
import { useScrollLock } from '../showcase/hooks/useScrollLock';
import { datesMessageOf, isCalendarOption, sendThroughWidget } from './chatDates';

type ChatDateDialogProps = { readonly hostRef: RefObject<HTMLElement | null> };

// The site's calendar in a dialog over the page for the robot's "Outra data": a sheet that fits the screen on a phone, centred on a computer.
export function ChatDateDialog({ hostRef }: ChatDateDialogProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let frame = 0;
    let root: ShadowRoot | undefined;
    const onClick = (event: Event): void => {
      if (!isCalendarOption(event.target)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      setIsOpen(true);
    };
    const attach = (): void => {
      const shadowRoot = hostRef.current?.shadowRoot;
      if (!shadowRoot) { frame = requestAnimationFrame(attach); return; }
      root = shadowRoot;
      // Capture phase: runs before the option's own handler, which would send the label.
      root.addEventListener('click', onClick, true);
    };
    attach();
    return () => { cancelAnimationFrame(frame); root?.removeEventListener('click', onClick, true); };
  }, [hostRef]);

  if (!isOpen) return null;
  return <ChatDateSheet onClose={() => setIsOpen(false)} onSend={(text) => { const root = hostRef.current?.shadowRoot; if (root) sendThroughWidget(root, text); setIsOpen(false); }} />;
}

function ChatDateSheet({ onClose, onSend }: { readonly onClose: () => void; readonly onSend: (text: string) => void }): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<DateRange>({ checkIn: undefined, checkOut: undefined });
  const [openSignal, setOpenSignal] = useState(0);
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);
  // The calendar opens by itself: the dialog exists to pick dates.
  useEffect(() => { setOpenSignal(1); }, []);
  const { checkIn, checkOut } = range;

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <div className="checkout-scrim chat-date-scrim" onClick={handleScrimClick}>
      <div className="checkout chat-date-dialog" role="dialog" aria-modal="true" aria-labelledby="chatDateTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="chatDateTitle">{t('site.chat.dates.title')}</h2>
          <button type="button" className="icon-button" aria-label={t('site.chat.dates.close')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body"><div className="checkout-stage">
          <p className="portal-note"><Icon name="calendar" /><span>{t('site.chat.dates.hint')}</span></p>
          <div className="form-field">
            <DateRangePicker id="chatDates" label={t('site.chat.dates.title')} range={range} isCompact openSignal={openSignal} onChange={setRange} />
          </div>
          <div className="checkout-actions">
            <button type="button" className="btn btn-primary" disabled={checkIn === undefined || checkOut === undefined} onClick={() => { if (checkIn !== undefined) onSend(datesMessageOf({ checkIn, checkOut })); }}>
              <Icon name="check" /><span>{t('site.chat.dates.send')}</span>
            </button>
          </div>
        </div></div>
      </div>
    </div>
  );
}
