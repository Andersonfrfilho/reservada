// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

import type { GuestReservation } from '../../api/types';
import { BrandIcon, type BrandName } from '../../components/BrandIcon';
import { useSiteIdentity } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { CANCELLED_STATUSES } from '../../lib/stayCalendar';
import { downloadStayIcs } from '../../lib/downloadStayIcs';
import { buildGoogleCalendarUrl, buildOutlookCalendarUrl, type StayCalendarLinkParams } from '../../lib/stayCalendarLinks';
import { usePopover } from '../hooks/usePopover';
import { PopoverPortal } from '../popover/PopoverPortal';
import { useAnchoredPosition } from '../popover/useAnchoredPosition';
import { Icon } from './Icon';

type CalendarOption = {
  readonly id: string;
  readonly label: string;
  readonly brand: BrandName | undefined;
  readonly href: string | undefined;
};

// Web calendars open prefilled in a new tab; Apple and "other" get the .ics file, which every calendar app imports.
export function AddToCalendarMenu({ stay }: { readonly stay: GuestReservation }): ReactNode {
  const { name, cityLabel } = useSiteIdentity();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen, shouldMatchWidth: false });
  const menuId = useId();

  useEffect(() => {
    if (popover.isOpen) panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [popover.isOpen]);

  const params: StayCalendarLinkParams = { ...stay, updatedAt: new Date(stay.updatedAt), isCancelled: CANCELLED_STATUSES.has(stay.status), siteName: name, locationLabel: cityLabel };
  const options: readonly CalendarOption[] = [
    { id: 'google', label: t('showcase.calendar.google'), brand: 'googlecalendar', href: buildGoogleCalendarUrl(params) },
    { id: 'outlook', label: 'Outlook', brand: 'microsoftoutlook', href: buildOutlookCalendarUrl(params) },
    { id: 'apple', label: t('showcase.calendar.apple'), brand: 'apple', href: undefined },
    { id: 'ics', label: t('showcase.calendar.ics'), brand: undefined, href: undefined },
  ];

  function close(shouldRefocus: boolean): void {
    popover.close();
    if (shouldRefocus) triggerRef.current?.focus();
  }

  function handleDownload(): void {
    downloadStayIcs(params);
    close(true);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const index = items.indexOf(document.activeElement as HTMLElement);
    const targets: Record<string, number> = { ArrowDown: (index + 1) % items.length, ArrowUp: (index - 1 + items.length) % items.length, Home: 0, End: items.length - 1 };
    const target = targets[event.key];
    if (target !== undefined) {
      event.preventDefault();
      items[target]?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      if (event.key === 'Escape') event.preventDefault();
      close(event.key === 'Escape');
    }
  }

  return (
    <div className="calendar-menu-root" ref={rootRef}>
      <button type="button" className="stay-action" ref={triggerRef} aria-haspopup="menu" aria-expanded={popover.isOpen} aria-controls={popover.isOpen ? menuId : undefined} onClick={popover.toggle}>
        <Icon name="calendar" /><span>{t('showcase.calendar.add')}</span><Icon name="chevron-down" />
      </button>
      {popover.isOpen && (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover calendar-menu" ref={panelRef} id={menuId} role="menu" aria-label={t('showcase.calendar.add')} onKeyDown={handleMenuKeyDown}>
            {options.map((option) => {
              const content = <>{option.brand === undefined ? <Icon name="download" /> : <BrandIcon brand={option.brand} />}<span>{option.label}</span></>;
              return option.href === undefined
                ? <button key={option.id} type="button" role="menuitem" className="calendar-option" onClick={handleDownload}>{content}</button>
                : <a key={option.id} role="menuitem" className="calendar-option" href={option.href} target="_blank" rel="noopener noreferrer" onClick={() => close(false)}>{content}</a>;
            })}
          </div>
        </PopoverPortal>
      )}
    </div>
  );
}
