// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import './tooltip.css';

type TooltipProps = { readonly text: string; readonly children: ReactNode };

// Visible tip on hover and keyboard focus (never the native title); the wrapped button keeps its own aria-label.
export function Tooltip({ text, children }: TooltipProps): ReactNode {
  return <span className="tip" data-tip={text}>{children}</span>;
}
