// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';

type PopoverPortalProps = {
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
};

// Stays inside the dialog (focus trap) or the .showcase root (scoped CSS and tokens) that holds the trigger; the body is the last resort.
export function PopoverPortal({ anchorRef, children }: PopoverPortalProps): ReactNode {
  const anchor = anchorRef.current;
  const target = anchor?.closest('[role="dialog"], dialog') ?? anchor?.closest('.showcase') ?? document.body;
  return createPortal(children, target);
}
