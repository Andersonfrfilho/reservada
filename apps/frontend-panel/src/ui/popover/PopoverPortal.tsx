// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';

import './anchoredPopover.css';

type PopoverPortalProps = {
  readonly anchorRef: RefObject<HTMLElement | null>;
  // Classes of the original container, so descendant CSS scoped to it (e.g. `.date-range .popover`) still matches.
  readonly hostClassName?: string;
  readonly children: ReactNode;
};

// A modal <dialog> makes everything outside it inert, so the panel goes into the dialog that holds the trigger, else into the body.
export function PopoverPortal({ anchorRef, hostClassName, children }: PopoverPortalProps): ReactNode {
  const target = anchorRef.current?.closest('dialog') ?? document.body;
  return createPortal(<div className={hostClassName === undefined ? 'popover-host' : `popover-host ${hostClassName}`}>{children}</div>, target);
}
