// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

// A block that was not there on the first paint (campaign strip, season notice, suggestions) grows from 0 height with a fade instead of pushing the
// page down. Render it only once its data is ready (decide first, render after); reduced motion turns the animation off (styles/motion-tokens.css).
export function RevealHeight({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="reveal-height">
      <div className="reveal-height-inner">{children}</div>
    </div>
  );
}
