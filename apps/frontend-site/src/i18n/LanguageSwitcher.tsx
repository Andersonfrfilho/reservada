// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { LOCALE_NATIVE_NAMES, LOCALE_SHORT_CODES, SITE_LOCALES, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';
import { usePopover } from '../showcase/hooks/usePopover';
import { PopoverPortal } from '../showcase/popover/PopoverPortal';
import { useAnchoredPosition } from '../showcase/popover/useAnchoredPosition';
import { Icon } from '../showcase/components/Icon';
import '../styles/language-switcher.css';
import { CURRENT_LOCALE } from './currentLocale';
import { LanguageFlag } from './LanguageFlag';
import { useCjkLabelFont } from './useCjkLabelFont';
import { switchLocale } from './localeChoice';
import { t } from './messages';

type LanguageSwitcherProps = { readonly id: string; readonly className?: string };

// Discreet: globe + code; the list shows each language in its own language. Choosing navigates to the same page in that language.
export function LanguageSwitcher({ id, className }: LanguageSwitcherProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: triggerRef, panelRef, isOpen: popover.isOpen });
  const currentIndex = SITE_LOCALES.indexOf(CURRENT_LOCALE);
  const [activeIndex, setActiveIndex] = useState(currentIndex);
  const listId = `${id}-list`;
  useCjkLabelFont();

  useEffect(() => {
    if (popover.isOpen) listRef.current?.focus();
  }, [popover.isOpen]);

  function choose(locale: SiteLocale | undefined): void {
    popover.close();
    if (locale === undefined || locale === CURRENT_LOCALE) { triggerRef.current?.focus(); return; }
    switchLocale(locale);
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      setActiveIndex((index) => (index + step + SITE_LOCALES.length) % SITE_LOCALES.length);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(SITE_LOCALES[activeIndex]);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      popover.close();
      if (event.key === 'Escape') triggerRef.current?.focus();
    }
  }

  return (
    <div className={['language-switcher', className].filter(Boolean).join(' ')} ref={rootRef}>
      <button type="button" className="language-switcher-trigger" id={id} ref={triggerRef} aria-haspopup="listbox" aria-expanded={popover.isOpen} aria-controls={listId}
        aria-label={t('i18n.switcher.label', { language: LOCALE_NATIVE_NAMES[CURRENT_LOCALE] })} data-tip={t('i18n.switcher.tip')}
        onClick={() => { setActiveIndex(currentIndex); popover.toggle(); }}>
        <LanguageFlag locale={CURRENT_LOCALE} /><span>{LOCALE_SHORT_CODES[CURRENT_LOCALE]}</span>
      </button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={triggerRef}>
          <div className="anchored-popover" ref={panelRef}>
            <ul className="sort-list language-list" id={listId} role="listbox" tabIndex={-1} aria-label={t('i18n.switcher.listLabel')} ref={listRef}
              aria-activedescendant={`${listId}-${activeIndex}`} onKeyDown={handleListKeyDown}>
              {SITE_LOCALES.map((locale, index) => (
                <li key={locale} role="option" id={`${listId}-${index}`} lang={locale} aria-selected={locale === CURRENT_LOCALE} className={index === activeIndex ? 'is-active' : undefined}
                  onClick={() => choose(locale)} onMouseMove={() => setActiveIndex(index)}>
                  <Icon name="check" /><LanguageFlag locale={locale} /><span>{LOCALE_NATIVE_NAMES[locale]}</span>
                </li>
              ))}
            </ul>
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
