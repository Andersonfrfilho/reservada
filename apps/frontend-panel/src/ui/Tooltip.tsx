// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { WideTooltip } from './WideTooltip';

import './tooltip.css';

type TooltipProps = { readonly text: string; readonly children: ReactNode; readonly isWide?: boolean; readonly isFocusable?: boolean };

// Short tip: visible on hover and keyboard focus (never the native title); the wrapped button keeps its own aria-label.
export function Tooltip({ text, children, isWide = false, isFocusable = false }: TooltipProps): ReactNode {
  if (isWide) return <WideTooltip text={text} isFocusable={isFocusable}>{children}</WideTooltip>;
  return <span className="tip" data-tip={text}>{children}</span>;
}
