// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import './tooltip.css';

type TooltipProps = { readonly text: string; readonly children: ReactNode; readonly isWide?: boolean; readonly isFocusable?: boolean; readonly isEnd?: boolean };

// Visible tip on hover and keyboard focus (never the native title); the wrapped button keeps its own aria-label.
export function Tooltip({ text, children, isWide = false, isFocusable = false, isEnd = false }: TooltipProps): ReactNode {
  const className = ['tip', isWide ? 'tip--wide' : '', isEnd ? 'tip--end' : ''].filter((name) => name !== '').join(' ');
  return <span className={className} data-tip={text} tabIndex={isFocusable ? 0 : undefined}>{children}</span>;
}
