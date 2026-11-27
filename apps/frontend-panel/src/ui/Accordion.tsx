// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';

import './accordion.css';

type AccordionItemProps = {
  readonly title: string;
  readonly summary?: string | undefined;
  readonly icon: IconName;
  readonly status: { readonly label: string; readonly tone: 'neutral' | 'done' | 'error' };
  readonly isOpen: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
};

const STATUS_ICON = { neutral: 'edit', done: 'check', error: 'alert' } as const;

// One collapsible section: a header button (title, who, state chip) over a panel; collapsed by default, state icon + word + color.
export function AccordionItem({ title, summary, icon, status, isOpen, onToggle, children }: AccordionItemProps): ReactNode {
  const id = useId();
  return (
    <li className={`accordion-item${isOpen ? ' is-open' : ''}${status.tone === 'error' ? ' has-error' : ''}`}>
      <h4 className="accordion-heading">
        <button type="button" className="accordion-trigger" id={`${id}-trigger`} aria-expanded={isOpen} aria-controls={`${id}-panel`} onClick={onToggle}>
          <Icon name={icon} />
          <span className="accordion-title">{title}</span>
          {summary ? <span className="accordion-summary">{summary}</span> : null}
          <span className={`accordion-chip is-${status.tone}`}><Icon name={STATUS_ICON[status.tone]} />{status.label}</span>
          <Icon name="chevron-down" />
        </button>
      </h4>
      <div className="accordion-panel" id={`${id}-panel`} role="region" aria-labelledby={`${id}-trigger`} hidden={!isOpen}>{children}</div>
    </li>
  );
}
