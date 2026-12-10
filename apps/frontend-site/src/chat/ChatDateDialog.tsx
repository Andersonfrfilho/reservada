// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';

import { useFocusTrap } from '../hooks/useFocusTrap';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { DateRangeMonth } from '../showcase/components/DateRangeMonth';
import { diffInDays, formatRangeLabel, today } from '../showcase/stayDates';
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

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function ChatDateSheet({ onClose, onSend }: { readonly onClose: () => void; readonly onSend: (text: string) => void }): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [checkIn, setCheckIn] = useState<Date | undefined>(undefined);
  const [checkOut, setCheckOut] = useState<Date | undefined>(undefined);
  const [hover, setHover] = useState<Date | undefined>(undefined);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(today()));
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  // First tap is the arrival, the next one after it the departure; a tap before the arrival (or after a full range) starts over.
  function handlePick(date: Date): void {
    if (checkIn !== undefined && checkOut === undefined && date > checkIn) { setCheckOut(date); setHover(undefined); return; }
    setCheckIn(date);
    setCheckOut(undefined);
  }

  const canGoBack = viewMonth > startOfMonth(today());
  const summary = checkIn === undefined ? t('booking.dates.tapCheckIn') : checkOut === undefined ? t('booking.dates.nowCheckOut') : `${formatRangeLabel(checkIn, checkOut)} · ${t('booking.dates.nights', { count: diffInDays(checkIn, checkOut) })}`;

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
        <div className="chat-date-body">
          <p className="chat-date-hint">{t('site.chat.dates.hint')}</p>
          <div className="chat-date-nav">
            <button type="button" className="icon-button" aria-label={t('booking.dates.previousMonth')} disabled={!canGoBack} onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}><Icon name="chevron-left" /></button>
            <strong role="status">{summary}</strong>
            <button type="button" className="icon-button" aria-label={t('booking.dates.nextMonth')} onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}><Icon name="chevron-right" /></button>
          </div>
          <DateRangeMonth monthStart={viewMonth} selection={{ checkIn, checkOut, hover, focusDate: checkIn ?? today() }} onPick={handlePick} onHover={(date) => { if (checkIn !== undefined && checkOut === undefined) setHover(date); }} />
          <div className="checkout-actions">
            <button type="button" className="btn btn-primary" disabled={checkIn === undefined || checkOut === undefined} onClick={() => { if (checkIn !== undefined) onSend(datesMessageOf({ checkIn, checkOut })); }}>
              <Icon name="check" /><span>{t('site.chat.dates.send')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
